import type * as ts from "typescript/ast";
import type { Annotations } from "../Type/AnnotatedType.js";

export interface AnnotationsReader {
    getAnnotations(node: ts.Node): Annotations | undefined;
}
