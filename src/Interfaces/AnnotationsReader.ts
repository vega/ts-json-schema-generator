import type { Node } from "typescript/ast";
import type { Annotations } from "../Type/AnnotatedType.js";

export interface AnnotationsReader {
    getAnnotations(node: Node): Annotations | undefined;
}
