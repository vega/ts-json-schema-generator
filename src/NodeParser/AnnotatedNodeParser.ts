import { isTypeAliasDeclaration, SyntaxKind, type Node } from "typescript/ast";
import type { Program } from "typescript/sync";
import type { AnnotationsReader } from "../AnnotationsReader.js";
import { ExtendedAnnotationsReader } from "../AnnotationsReader/ExtendedAnnotationsReader.js";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { AnnotatedType } from "../Type/AnnotatedType.js";
import type { BaseType } from "../Type/BaseType.js";
import type { ReferenceType } from "../Type/ReferenceType.js";
import { removeUndefined } from "../Utils/removeUndefined.js";
import { DefinitionType } from "../Type/DefinitionType.js";
import { UnionType } from "../Type/UnionType.js";
import { AnyType } from "../Type/AnyType.js";
import { unwrapPreserved } from "../Utils/unwrapPreserved.js";

export class AnnotatedNodeParser implements SubNodeParser {
    /**
     * @param program Identifies the files of the default library. Without it, they are recognized by their path.
     */
    public constructor(
        protected childNodeParser: SubNodeParser,
        protected annotationsReader: AnnotationsReader,
        protected program?: Program,
    ) {}

    protected isDefaultLibraryFile(node: Node): boolean {
        const sourceFile = node.getSourceFile();

        // Only declaration files can be part of the default library, so other files do not need a request.
        if (!sourceFile?.isDeclarationFile) {
            return false;
        } else if (this.program) {
            return this.program.isSourceFileDefaultLibrary(sourceFile);
        }

        // The default library is in the `lib` directory of `typescript` or of a platform package like
        // `@typescript/typescript-linux-x64`.
        return /[/\\]typescript(-[^/\\]+)?[/\\]lib[/\\]lib\.[^/\\]+\.d\.ts$/i.test(sourceFile.fileName);
    }

    public supportsNode(node: Node): boolean {
        return this.childNodeParser.supportsNode(node);
    }

    public createType(node: Node, context: Context, reference?: ReferenceType): BaseType {
        const annotatedNode = this.getAnnotatedNode(node);
        let annotations = this.annotationsReader.getAnnotations(annotatedNode);
        const nullable = this.getNullable(annotatedNode);

        // Short-circuit parsing the underlying type if an explicit ref annotation was passed.
        if (annotations && "$ref" in annotations) {
            return new AnnotatedType(new AnyType(), annotations, nullable);
        }

        const baseType = this.childNodeParser.createType(node, context, reference);

        // Don't return annotations for lib types such as Exclude, but keep those of the members of lib types.
        // Sourceless nodes may not have a fileName, just ignore them.
        if (annotatedNode === node && this.isDefaultLibraryFile(node)) {
            let specialCase = false;

            // Special case for Exclude<T, U>: use the annotation of T.
            if (isTypeAliasDeclaration(node) && node.name.text === "Exclude") {
                let t = context.getArgument("T");
                if (t && !context.preservesPromises()) {
                    t = unwrapPreserved(t);
                }

                // Handle optional properties.
                if (t instanceof UnionType) {
                    t = removeUndefined(t).newType;
                }

                if (t instanceof DefinitionType) {
                    t = t.getType();
                }

                if (t instanceof AnnotatedType) {
                    annotations = t.getAnnotations();
                    specialCase = true;
                }
            }

            if (!specialCase) {
                return baseType;
            }
        }

        return !annotations && !nullable ? baseType : new AnnotatedType(baseType, annotations || {}, nullable);
    }

    protected getNullable(annotatedNode: Node) {
        return this.annotationsReader instanceof ExtendedAnnotationsReader
            ? this.annotationsReader.isNullable(annotatedNode)
            : false;
    }

    protected getAnnotatedNode(node: Node): Node {
        if (!node.parent) {
            return node;
        } else if (node.parent.kind === SyntaxKind.PropertySignature) {
            return node.parent;
        } else if (node.parent.kind === SyntaxKind.PropertyDeclaration) {
            return node.parent;
        } else if (node.parent.kind === SyntaxKind.IndexSignature) {
            return node.parent;
        } else if (node.parent.kind === SyntaxKind.Parameter) {
            return node.parent;
        } else {
            return node;
        }
    }
}
