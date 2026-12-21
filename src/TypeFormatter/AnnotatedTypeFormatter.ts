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
    // The members of an object-only union, like the one of the OpenAPI discriminator, cannot make it accept `null`.
    const union = def.type === "object" ? undefined : def.oneOf || def.anyOf;
    if (union && union.filter((d) => typeof d === "object" && d.type === "null").length === 0) {
        union.push({ type: "null" });
    } else if (def.type && def.type !== "object") {
        if (Array.isArray(def.type)) {
            if (def.type.indexOf("null") === -1) {
                def.type.push("null");
            }
        } else if (def.type !== "null") {
            def.type = [def.type, "null"];
        }

        // enums need null as an option
        if (def.enum && def.enum.indexOf(null) === -1) {
            def.enum.push(null);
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
        // The annotations belong to the type and are part of its id, so they are not changed here.
        const annotations = { ...type.getAnnotations() };
        delete annotations.discriminator;

        const def: Definition = {
            ...this.childTypeFormatter.getDefinition(this.getAnnotatedType(type)),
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

        return replaceUnion(type.getType(), new DiscriminatedUnionType(union, discriminator));
    }
}

/**
 * Follows the names of a type like `derefType`, but keeps the annotations on the way to the union. A `@discriminator`
 * tag among them is dropped, because the outer tag replaces it.
 */
function replaceUnion(type: BaseType, union: DiscriminatedUnionType): BaseType {
    if (type instanceof AnnotatedType) {
        const annotations = { ...type.getAnnotations() };
        delete annotations.discriminator;

        return new AnnotatedType(replaceUnion(type.getType(), union), annotations, type.isNullable());
    }
    if (
        type instanceof AliasType ||
        type instanceof DefinitionType ||
        (type instanceof ReferenceType && type.hasType())
    ) {
        return replaceUnion(type.getType(), union);
    }

    return union;
}
