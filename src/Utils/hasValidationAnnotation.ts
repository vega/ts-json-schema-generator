import type { AnnotatedType } from "../Type/AnnotatedType.js";

const DESCRIPTIVE_TAGS = new Set([
    "title",
    "description",
    "markdownDescription",
    "fullDescription",
    "$comment",
    "examples",
    "default",
    "deprecated",
    // Not a keyword: it only changes how the schema of a union is written.
    "discriminator",
]);

/**
 * Whether the annotations of a type can change which values its schema accepts. They are spread over the schema as
 * keywords, so every tag that is not known to only describe the type counts, like the ones of `extraTags`.
 */
export function hasValidationAnnotation(type: AnnotatedType): boolean {
    return type.isNullable() || Object.keys(type.getAnnotations()).some((tag) => !DESCRIPTIVE_TAGS.has(tag));
}
