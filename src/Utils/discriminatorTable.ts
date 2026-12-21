import { AliasType } from "../Type/AliasType.js";
import { AnnotatedType } from "../Type/AnnotatedType.js";
import type { BaseType } from "../Type/BaseType.js";
import { BooleanType } from "../Type/BooleanType.js";
import { DefinitionType } from "../Type/DefinitionType.js";
import { EnumType } from "../Type/EnumType.js";
import { IntersectionType } from "../Type/IntersectionType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { NeverType } from "../Type/NeverType.js";
import { NullType } from "../Type/NullType.js";
import { ObjectType } from "../Type/ObjectType.js";
import { ReferenceType } from "../Type/ReferenceType.js";
import { UndefinedType } from "../Type/UndefinedType.js";
import { UnionType } from "../Type/UnionType.js";
import { derefType } from "./derefType.js";

export type DiscriminatorValue = string | number | boolean | null;

/**
 * What a member of a union accepts for the discriminator property.
 *
 * `values` and `optional` may say more than the member accepts, never less. A member that is listed for a value it
 * rejects only makes the errors of a validator longer. A member that is missing for a value it accepts makes the
 * schema reject valid data.
 */
export interface DiscriminatorKind {
    /** `"any"` when the property can hold a value that is not a known literal. */
    values: ReadonlySet<DiscriminatorValue> | "any";
    /** Whether the property can be absent. */
    optional: boolean;
    /** Whether the member itself lists the literals, which the OpenAPI keyword needs. */
    inline: boolean;
}

export interface DiscriminatorMember extends DiscriminatorKind {
    type: BaseType;
}

export interface DiscriminatorTable {
    /** The members that only accept objects. */
    members: DiscriminatorMember[];
    /** Every other member, like `null`, arrays, `any` and the types that this file does not know. */
    others: BaseType[];
}

const ABSENT: DiscriminatorKind = { values: new Set(), optional: true, inline: true };
const UNKNOWN: DiscriminatorKind = { values: "any", optional: true, inline: false };
const NOT_LITERAL: DiscriminatorKind = { values: "any", optional: false, inline: false };

// Annotations are spread over the schema of their type, so any other tag can change what the type accepts. A tagged
// union accepts what its union accepts.
const HARMLESS_TAGS = new Set([
    "title",
    "description",
    "markdownDescription",
    "fullDescription",
    "$comment",
    "examples",
    "default",
    "deprecated",
    "discriminator",
]);

interface ObjectKind {
    /** The kind of the property, when the object declares it. */
    declared?: DiscriminatorKind;
    /** Whether the object rejects the properties that it does not declare. */
    closed: boolean;
}

function literals(values: readonly DiscriminatorValue[]): DiscriminatorKind {
    return { values: new Set(values), optional: false, inline: true };
}

function merge(kinds: readonly DiscriminatorKind[]): DiscriminatorKind {
    const values = new Set<DiscriminatorValue>();
    let any = false;

    for (const kind of kinds) {
        if (kind.values === "any") {
            any = true;
        } else {
            for (const value of kind.values) {
                values.add(value);
            }
        }
    }

    return {
        values: any ? "any" : values,
        optional: kinds.some((kind) => kind.optional),
        inline: kinds.every((kind) => kind.inline),
    };
}

function isHarmless(type: AnnotatedType): boolean {
    return !type.isNullable() && Object.keys(type.getAnnotations()).every((tag) => HARMLESS_TAGS.has(tag));
}

function getPropertyKind(type: BaseType): DiscriminatorKind {
    if (type instanceof AnnotatedType) {
        const kind = getPropertyKind(type.getType());
        // The property is still optional when the type under the annotation has `undefined`.
        return isHarmless(type) ? kind : { ...NOT_LITERAL, optional: kind.optional };
    }
    if (type instanceof AliasType) {
        return getPropertyKind(type.getType());
    }
    if (type instanceof DefinitionType || (type instanceof ReferenceType && type.hasType())) {
        return { ...getPropertyKind(type.getType()), inline: false };
    }
    if (type instanceof LiteralType) {
        return literals([type.getValue()]);
    }
    if (type instanceof NullType) {
        return literals([null]);
    }
    if (type instanceof BooleanType) {
        return literals([true, false]);
    }
    if (type instanceof EnumType) {
        return literals(type.getValues());
    }
    if (type instanceof UndefinedType || type instanceof NeverType) {
        return ABSENT;
    }
    if (type instanceof UnionType) {
        return merge(type.getTypes().map(getPropertyKind));
    }

    // `string`, `number`, template literals, `any` and every type that is added later.
    return NOT_LITERAL;
}

/**
 * The parts of `A & B`, and an interface with the interfaces that it extends, are formatted as one object. That object
 * requires the property when one part does, it is closed when every part is, and the annotations of the parts are
 * left out.
 *
 * @returns `undefined` when a part is not an object.
 */
function getObjectKind(type: BaseType, property: string): ObjectKind | undefined {
    const object = derefType(type);
    const parts: ObjectKind[] = [];

    if (object instanceof ObjectType) {
        const own = object.getProperties().find((item) => item.getName() === property);
        const closed = object.getAdditionalProperties() === false;

        // An own property replaces the one of a base. One of type `never` is not formatted.
        if (own && !(derefType(own.getType()) instanceof NeverType)) {
            const kind = getPropertyKind(own.getType());
            return { declared: { ...kind, optional: kind.optional || !own.isRequired() }, closed };
        }

        parts.push({ closed });
    } else if (!(object instanceof IntersectionType)) {
        return undefined;
    }

    for (const item of object instanceof ObjectType ? object.getBaseTypes() : object.getTypes()) {
        const part = getObjectKind(item, property);
        if (!part) {
            return undefined;
        }
        parts.push(part);
    }

    const declared = parts.flatMap((part) => part.declared ?? []);

    return {
        declared:
            declared.length > 0 ? { ...merge(declared), optional: declared.every((kind) => kind.optional) } : undefined,
        closed: parts.every((part) => part.closed),
    };
}

/**
 * @returns `undefined` when the member is not known to accept only objects.
 */
function getMemberKind(type: BaseType, property: string): DiscriminatorKind | undefined {
    if (type instanceof AnnotatedType) {
        return isHarmless(type) ? getMemberKind(type.getType(), property) : undefined;
    }
    if (
        type instanceof AliasType ||
        type instanceof DefinitionType ||
        (type instanceof ReferenceType && type.hasType())
    ) {
        return getMemberKind(type.getType(), property);
    }

    // A union that is one member, like the alias `Cat` in `Cat | Dog`.
    if (type instanceof UnionType) {
        const kinds: DiscriminatorKind[] = [];

        for (const member of type.getTypes()) {
            const kind = getMemberKind(member, property);
            if (!kind) {
                return undefined;
            }
            kinds.push(kind);
        }

        return merge(kinds);
    }

    const object = getObjectKind(type, property);

    return object && (object.declared ?? (object.closed ? ABSENT : UNKNOWN));
}

/**
 * Describes what each member of a union accepts for a property, from the types alone.
 */
export function createDiscriminatorTable(union: UnionType, property: string): DiscriminatorTable {
    const table: DiscriminatorTable = { members: [], others: [] };

    for (const type of union.getTypes()) {
        if (derefType(type) instanceof NeverType) {
            continue;
        }

        const kind = getMemberKind(type, property);
        if (kind) {
            table.members.push({ type, ...kind });
        } else {
            table.others.push(type);
        }
    }

    return table;
}

/**
 * The literal values of all members, in the order of the members.
 */
export function getDiscriminatorValues(table: DiscriminatorTable): DiscriminatorValue[] {
    const values = new Set<DiscriminatorValue>();

    for (const member of table.members) {
        if (member.values !== "any") {
            for (const value of member.values) {
                values.add(value);
            }
        }
    }

    return [...values];
}
