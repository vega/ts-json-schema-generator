import type { JSONSchema7 } from "json-schema";
import type { Config } from "../Config.js";
import { JsonTypeError } from "../Error/Errors.js";
import type { Definition } from "../Schema/Definition.js";
import type { SubTypeFormatter } from "../SubTypeFormatter.js";
import { AliasType } from "../Type/AliasType.js";
import { AnnotatedType } from "../Type/AnnotatedType.js";
import type { BaseType } from "../Type/BaseType.js";
import { BooleanType } from "../Type/BooleanType.js";
import { DefinitionType } from "../Type/DefinitionType.js";
import { DiscriminatedUnionType } from "../Type/DiscriminatedUnionType.js";
import { EnumType } from "../Type/EnumType.js";
import { IntersectionType } from "../Type/IntersectionType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { NeverType } from "../Type/NeverType.js";
import { NullType } from "../Type/NullType.js";
import { ObjectType } from "../Type/ObjectType.js";
import { ReferenceType } from "../Type/ReferenceType.js";
import { UndefinedType } from "../Type/UndefinedType.js";
import { UnionType } from "../Type/UnionType.js";
import type { TypeFormatter } from "../TypeFormatter.js";
import { derefType } from "../Utils/derefType.js";
import { isNarrowingAnnotation } from "../Utils/isNarrowingAnnotation.js";
import { uniqueArray } from "../Utils/uniqueArray.js";

type DiscriminatorValue = string | number | boolean | null;

/**
 * What a type accepts for the discriminator property, or `"any"` when the property can hold a value that is not a
 * known literal.
 *
 * It may say more than the type accepts, never less. A member that is listed for a value it rejects only makes the
 * errors of a validator longer. A member that is missing for a value it accepts makes the schema reject valid data.
 */
type Discriminant = Literals | "any";

interface Literals {
    values: ReadonlySet<DiscriminatorValue>;
    /** Whether the property can be absent. */
    optional: boolean;
    /** Whether the member itself lists the values, which the OpenAPI keyword needs. */
    inline: boolean;
}

interface ObjectDiscriminant {
    /** Missing when the object does not declare the property. */
    declared?: Discriminant;
    /** Whether the object rejects the properties that it does not declare. */
    closed: boolean;
}

/** A member that the property can select. */
interface Member extends Literals {
    type: BaseType;
}

/** A member that is formatted next to the selected ones. */
interface Other {
    type: BaseType;
    /** Whether it only accepts objects, so only its property is the reason. */
    object: boolean;
}

interface Clause {
    if: Definition;
    members: Member[];
}

const ABSENT: Literals = { values: new Set(), optional: true, inline: true };

function literals(values: readonly DiscriminatorValue[]): Literals {
    return { values: new Set(values), optional: false, inline: true };
}

/** The discriminant of a type that accepts what any of the given ones accept. */
function merge(discriminants: readonly Discriminant[]): Discriminant {
    const values = new Set<DiscriminatorValue>();
    let optional = false;
    let inline = true;

    for (const discriminant of discriminants) {
        if (discriminant === "any") {
            return "any";
        }
        for (const value of discriminant.values) {
            values.add(value);
        }
        optional ||= discriminant.optional;
        inline &&= discriminant.inline;
    }

    return { values, optional, inline };
}

function getPropertyDiscriminant(type: BaseType, formatter: TypeFormatter): Discriminant {
    if (type instanceof AnnotatedType) {
        return isNarrowingAnnotation(type, formatter) ? getPropertyDiscriminant(type.getType(), formatter) : "any";
    }
    if (type instanceof AliasType) {
        return getPropertyDiscriminant(type.getType(), formatter);
    }
    if (type instanceof DefinitionType || (type instanceof ReferenceType && type.hasType())) {
        const discriminant = getPropertyDiscriminant(type.getType(), formatter);
        return discriminant === "any" ? discriminant : { ...discriminant, inline: false };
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
        return merge(type.getTypes().map((item) => getPropertyDiscriminant(item, formatter)));
    }

    // `string`, `number`, template literals, `any` and every type that is added later.
    return "any";
}

/**
 * The parts of `A & B`, and an interface with the interfaces that it extends, are formatted as one object. That object
 * requires the property when one part does, it is closed when every part is, and the annotations of the parts are
 * left out.
 *
 * @returns `undefined` when a part is not an object.
 */
function getObjectDiscriminant(
    type: BaseType,
    property: string,
    formatter: TypeFormatter,
): ObjectDiscriminant | undefined {
    const object = derefType(type);
    const parts: ObjectDiscriminant[] = [];

    if (object instanceof ObjectType) {
        const own = object.getProperties().find((item) => item.getName() === property);
        const closed = object.getAdditionalProperties() === false;

        // An own property replaces the one of a base. One of type `never` is not formatted.
        if (own && !(derefType(own.getType()) instanceof NeverType)) {
            const declared = getPropertyDiscriminant(own.getType(), formatter);
            return {
                declared:
                    declared === "any" ? declared : { ...declared, optional: declared.optional || !own.isRequired() },
                closed,
            };
        }

        parts.push({ closed });
    } else if (!(object instanceof IntersectionType)) {
        return undefined;
    }

    for (const item of object instanceof ObjectType ? object.getBaseTypes() : object.getTypes()) {
        const part = getObjectDiscriminant(item, property, formatter);
        if (!part) {
            return undefined;
        }
        parts.push(part);
    }

    const closed = parts.every((part) => part.closed);
    const declared = parts.flatMap((part) => part.declared ?? []);
    if (declared.length === 0) {
        return { closed };
    }

    const merged = merge(declared);

    return {
        declared:
            merged === "any"
                ? merged
                : { ...merged, optional: declared.every((item) => item !== "any" && item.optional) },
        closed,
    };
}

/**
 * @returns `undefined` when the member is not known to accept only objects.
 */
function getMemberDiscriminant(type: BaseType, property: string, formatter: TypeFormatter): Discriminant | undefined {
    if (type instanceof AnnotatedType) {
        return isNarrowingAnnotation(type, formatter)
            ? getMemberDiscriminant(type.getType(), property, formatter)
            : undefined;
    }
    if (
        type instanceof AliasType ||
        type instanceof DefinitionType ||
        (type instanceof ReferenceType && type.hasType())
    ) {
        return getMemberDiscriminant(type.getType(), property, formatter);
    }

    // A union that is one member, like the alias `Cat` in `Cat | Dog`.
    if (type instanceof UnionType) {
        const discriminants: Discriminant[] = [];

        for (const member of type.getTypes()) {
            const discriminant = getMemberDiscriminant(member, property, formatter);
            if (!discriminant) {
                return undefined;
            }
            discriminants.push(discriminant);
        }

        return merge(discriminants);
    }

    const object = getObjectDiscriminant(type, property, formatter);
    if (!object) {
        return undefined;
    }
    if (object.declared) {
        return object.declared;
    }

    return object.closed ? ABSENT : "any";
}

export class DiscriminatedUnionTypeFormatter implements SubTypeFormatter {
    public constructor(
        protected childTypeFormatter: TypeFormatter,
        protected discriminatorType: Config["discriminatorType"] = "json-schema",
    ) {}

    public supportsType(type: BaseType): boolean {
        return type instanceof DiscriminatedUnionType;
    }

    public getDefinition(type: DiscriminatedUnionType): Definition {
        const members: Member[] = [];
        const others: Other[] = [];

        for (const item of type.getUnion().getTypes()) {
            if (derefType(item) instanceof NeverType) {
                continue;
            }

            const discriminant = getMemberDiscriminant(item, type.getDiscriminator(), this.childTypeFormatter);
            if (discriminant === undefined || discriminant === "any") {
                others.push({ type: item, object: discriminant === "any" });
            } else {
                members.push({ type: item, ...discriminant });
            }
        }

        return this.discriminatorType === "open-api"
            ? this.getOpenApiDefinition(type, members, others)
            : this.getJsonSchemaDefinition(type, members, others);
    }

    public getChildren(type: DiscriminatedUnionType): BaseType[] {
        return this.childTypeFormatter.getChildren(type.getUnion());
    }

    /**
     * An object reaches the clause of its value, and that clause lists every member that accepts the value. So the
     * schema accepts exactly what the `anyOf` of the union accepts. The others are formatted once, next to the clauses.
     */
    protected getJsonSchemaDefinition(type: DiscriminatedUnionType, members: Member[], others: Other[]): Definition {
        const discriminator = type.getDiscriminator();
        const values = uniqueArray(members.flatMap((member) => [...member.values]));
        const clauses = this.getClauses(discriminator, members, values);

        if (clauses.every((clause) => clause.members.length === members.length)) {
            // A single member has nothing to be told apart from. A misspelled property is in no member at all.
            if (members.length === 1 && (values.length > 0 || others.some((other) => other.object))) {
                return this.childTypeFormatter.getDefinition(type.getUnion());
            }

            throw new JsonTypeError(
                `Cannot discriminate ${type.getName()} by "${discriminator}": the property does not tell its members apart.`,
                type,
            );
        }

        const definition: Definition = {
            type: "object",
            properties: { [discriminator]: { enum: values } },
            ...(members.some((member) => member.optional) ? null : { required: [discriminator] }),
            allOf: clauses.map((clause) => ({ if: clause.if, then: this.getAnyOfDefinition(clause.members) })),
        };

        return others.length === 0
            ? definition
            : { anyOf: [definition, ...others.map((other) => this.childTypeFormatter.getDefinition(other.type))] };
    }

    protected getClauses(discriminator: string, members: Member[], values: DiscriminatorValue[]): Clause[] {
        const optionals = members.filter((member) => member.optional);
        // Without a member that allows it, the top-level `required` already rejects an absent property.
        const required = optionals.length > 0 ? { required: [discriminator] } : null;

        // The values that the same members accept share a clause.
        const groups = new Map<string, { values: DiscriminatorValue[]; members: Member[] }>();
        for (const value of values) {
            const indexes = members.flatMap((member, index) => (member.values.has(value) ? [index] : []));
            const key = indexes.join(",");
            const group = groups.get(key) ?? { values: [], members: indexes.map((index) => members[index]) };
            group.values.push(value);
            groups.set(key, group);
        }

        const clauses: Clause[] = [...groups.values()].map((group) => ({
            if: { properties: { [discriminator]: this.getValuesDefinition(group.values) }, ...required },
            members: group.members,
        }));

        if (optionals.length > 0) {
            clauses.push({
                if: { not: { properties: { [discriminator]: {} }, required: [discriminator] } },
                members: optionals,
            });
        }

        return clauses;
    }

    /**
     * The keyword cannot express a union that breaks one of its rules, so that union is an error.
     */
    protected getOpenApiDefinition(type: DiscriminatedUnionType, members: Member[], others: Other[]): Definition {
        const discriminator = type.getDiscriminator();
        const owners = new Map<DiscriminatorValue, Member>();
        const problems = others.map((other) =>
            other.object
                ? `${other.type.getName()} does not declare "${discriminator}" with a literal type`
                : `${other.type.getName()} is not an object`,
        );

        for (const member of members) {
            const name = member.type.getName();

            if (derefType(member.type) instanceof UnionType) {
                problems.push(`${name} is a union`);
            } else if (member.values.size === 0) {
                problems.push(`${name} does not have "${discriminator}"`);
            } else if (member.optional) {
                problems.push(`"${discriminator}" is optional in ${name}`);
            } else if (!member.inline) {
                problems.push(`${name} declares "${discriminator}" with a named type`);
            } else {
                for (const value of member.values) {
                    const owner = owners.get(value);
                    if (typeof value !== "string") {
                        problems.push(`${name} has the value ${JSON.stringify(value)}, which is not a string`);
                    } else if (owner) {
                        problems.push(`${owner.type.getName()} and ${name} both have the value "${value}"`);
                    }
                    owners.set(value, member);
                }
            }
        }

        if (problems.length > 0) {
            throw new JsonTypeError(
                `Cannot use the OpenAPI discriminator "${discriminator}" for ${type.getName()}: ${problems.join("; ")}.`,
                type,
            );
        }

        return {
            type: "object",
            discriminator: { propertyName: discriminator },
            required: [discriminator],
            oneOf: members.map((member) => this.childTypeFormatter.getDefinition(member.type)),
        } as JSONSchema7;
    }

    protected getAnyOfDefinition(members: readonly Member[]): Definition {
        const definitions = members.map((member) => this.childTypeFormatter.getDefinition(member.type));
        return definitions.length === 1 ? definitions[0] : { anyOf: definitions };
    }

    /**
     * Formats the values like a property of that type, so `"a" | "A"` is `{ type: "string", enum: ["a", "A"] }`.
     */
    protected getValuesDefinition(values: readonly DiscriminatorValue[]): Definition {
        const types = values.map((value) => (value === null ? new NullType() : new LiteralType(value)));
        return this.childTypeFormatter.getDefinition(types.length === 1 ? types[0] : new UnionType(types));
    }
}
