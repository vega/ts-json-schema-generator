import { JsonTypeError } from "../Error/Errors.js";
import type { Definition } from "../Schema/Definition.js";
import type { SubTypeFormatter } from "../SubTypeFormatter.js";
import { AliasType } from "../Type/AliasType.js";
import { AnnotatedType } from "../Type/AnnotatedType.js";
import type { BaseType } from "../Type/BaseType.js";
import { DefinitionType } from "../Type/DefinitionType.js";
import { DiscriminatedUnionType } from "../Type/DiscriminatedUnionType.js";
import { ReferenceType } from "../Type/ReferenceType.js";
import { UnionType } from "../Type/UnionType.js";
import type { TypeFormatter } from "../TypeFormatter.js";
import { derefType } from "../Utils/derefType.js";

export function makeNullable(def: Definition): Definition {
    if (typeof def !== "object") {
        // `true` already accepts `null`. `false` accepts nothing, so the nullable form is only `null`.
        return def ? true : { anyOf: [false, { type: "null" }] };
    }

    // A sibling `type: "object"` rejects `null` whatever the union lists, so that definition is wrapped instead.
    const union = def.type === "object" ? undefined : def.oneOf || def.anyOf;
    if (union && union.filter((d) => typeof d === "object" && d.type === "null").length === 0) {
        // The arrays can belong to the annotations or to the definition of the child, so new ones are built.
        def[def.oneOf ? "oneOf" : "anyOf"] = [...union, { type: "null" }];
    } else if (def.type && def.type !== "object") {
        if (Array.isArray(def.type)) {
            if (def.type.indexOf("null") === -1) {
                def.type = [...def.type, "null"];
            }
        } else if (def.type !== "null") {
            def.type = [def.type, "null"];
        }

        // enums need null as an option
        if (def.enum && def.enum.indexOf(null) === -1) {
            def.enum = [...def.enum, null];
        }
    } else {
        if (def.anyOf) {
            for (const d of def.anyOf) {
                if (typeof d === "object" && d.type === "null") {
                    return def;
                }
            }
        }

        const subdef: Definition = { ...def };
        delete subdef.description;
        delete subdef.title;
        delete subdef.default;

        for (const key of Object.keys(subdef)) {
            Reflect.deleteProperty(def, key);
        }
        def.anyOf = [subdef, { type: "null" }];
    }
    return def;
}

export class AnnotatedTypeFormatter implements SubTypeFormatter {
    public constructor(protected childTypeFormatter: TypeFormatter) {}

    public supportsType(type: BaseType): boolean {
        return type instanceof AnnotatedType;
    }
    public getDefinition(type: AnnotatedType): Definition {
        let annotations = type.getAnnotations();
        if ("discriminator" in annotations) {
            // The annotations belong to the type and are part of its id, so the tag is removed from a copy.
            annotations = { ...annotations };
            delete annotations.discriminator;
        }

        const child = this.childTypeFormatter.getDefinition(this.getAnnotatedType(type));
        if (typeof child !== "object" && Object.keys(annotations).length === 0) {
            return type.isNullable() ? makeNullable(child) : child;
        }

        // A boolean schema cannot carry keywords, so annotations are written on the equivalent object form.
        const annotated = typeof child === "object" ? child : child ? {} : { not: {} };
        const def = {
            ...annotated,
            ...annotations,
        };

        if ("$ref" in def && "type" in def) {
            delete def["$ref"];
        }

        if (type.isNullable()) {
            return makeNullable(def);
        }

        return def;
    }
    public getChildren(type: AnnotatedType): BaseType[] {
        return this.childTypeFormatter.getChildren(this.getAnnotatedType(type));
    }

    /**
     * The `@discriminator` tag only changes how the union under this annotation is formatted. The same union stays
     * a plain union everywhere else, so the result does not depend on which type is formatted first.
     */
    protected getAnnotatedType(type: AnnotatedType): BaseType {
        const { discriminator } = type.getAnnotations();
        if (discriminator === undefined) {
            return type.getType();
        }

        const union = derefType(type.getType());
        if (!(union instanceof UnionType)) {
            throw new JsonTypeError(
                `Cannot assign discriminator tag to type: ${union.getName()}. This tag can only be assigned to union types.`,
                union,
            );
        }
        if (typeof discriminator !== "string" || discriminator === "") {
            throw new JsonTypeError("The discriminator tag must name a property.", union);
        }

        return tagUnion(type.getType(), discriminator);
    }
}

/**
 * Follows the names of a type like `derefType` and replaces the union at the end, but keeps the annotations on the
 * way to it. A type that already has the same tag stays as it is, so it is still a reference to its definition.
 */
function tagUnion(type: BaseType, discriminator: string): BaseType {
    if (type instanceof UnionType) {
        return new DiscriminatedUnionType(type, discriminator);
    }
    if (type instanceof AnnotatedType) {
        if (type.getAnnotations().discriminator === discriminator) {
            return type;
        }

        const tagged = tagUnion(type.getType(), discriminator);
        if (tagged === type.getType()) {
            return type;
        }

        // The outer tag replaces the one of this type.
        const annotations = { ...type.getAnnotations() };
        delete annotations.discriminator;

        return new AnnotatedType(tagged, annotations, type.isNullable());
    }
    if (
        type instanceof AliasType ||
        type instanceof DefinitionType ||
        (type instanceof ReferenceType && type.hasType())
    ) {
        const tagged = tagUnion(type.getType(), discriminator);

        return tagged === type.getType() ? type : tagged;
    }

    return type;
}
