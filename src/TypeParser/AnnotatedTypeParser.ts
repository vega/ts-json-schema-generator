import type * as ts from "typescript/ast";
import type { Type } from "typescript/sync";
import type { AnnotationsReader } from "../AnnotationsReader.js";
import { ExtendedAnnotationsReader } from "../AnnotationsReader/ExtendedAnnotationsReader.js";
import type { Context } from "../NodeParser.js";
import { AnnotatedType } from "../Type/AnnotatedType.js";
import { AnyType } from "../Type/AnyType.js";
import type { BaseType } from "../Type/BaseType.js";
import type { TypeParser } from "../TypeParser.js";

/**
 * Adds the annotations of the node that a type was inferred for to the created type.
 */
export class AnnotatedTypeParser implements TypeParser {
    public constructor(
        protected childTypeParser: TypeParser,
        protected annotationsReader: AnnotationsReader,
    ) {}

    public createType(type: Type, node: ts.Node, context: Context): BaseType {
        const annotations = this.annotationsReader.getAnnotations(node);
        const nullable =
            this.annotationsReader instanceof ExtendedAnnotationsReader
                ? this.annotationsReader.isNullable(node)
                : false;

        // Short-circuit parsing the underlying type if an explicit ref annotation was passed.
        if (annotations && "$ref" in annotations) {
            return new AnnotatedType(new AnyType(), annotations, nullable);
        }

        const baseType = this.childTypeParser.createType(type, node, context);

        return !annotations && !nullable ? baseType : new AnnotatedType(baseType, annotations || {}, nullable);
    }
}
