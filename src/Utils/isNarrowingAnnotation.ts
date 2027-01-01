import { AnnotatedType } from "../Type/AnnotatedType.js";
import type { TypeFormatter } from "../TypeFormatter.js";

/**
 * Whether the annotations of a type can only make its schema accept less.
 *
 * They are spread over the schema as keywords, and a keyword next to the others only adds a rule. So the schema can
 * only accept more through `@nullable`, or through an annotation that replaces a keyword that the schema has.
 */
export function isNarrowingAnnotation(type: AnnotatedType, formatter: TypeFormatter): boolean {
    if (type.isNullable()) {
        return false;
    }

    // The tag is not a keyword, and a tagged union accepts what its union accepts.
    const { discriminator, ...keywords } = type.getAnnotations();
    const names = Object.keys(keywords);
    if (names.length === 0) {
        return true;
    }

    const definition = formatter.getDefinition(
        discriminator === undefined ? type.getType() : new AnnotatedType(type.getType(), { discriminator }, false),
    );

    const replaceable = typeof definition === "object" ? Object.keys(definition) : [];

    // A type that refers to itself is still being formatted here, so its keywords are not known yet.
    if (replaceable.length === 0) {
        return false;
    }

    // A `$ref` replaces the keywords next to it, and a `type` removes the `$ref` next to it.
    if ("$ref" in keywords || (typeof definition === "object" && "$ref" in definition && "type" in keywords)) {
        return false;
    }

    return !names.some((name) => replaceable.includes(name));
}
