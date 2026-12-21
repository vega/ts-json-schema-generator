import { SyntaxKind, type NamedTupleMember, type TypeNode } from "typescript/ast";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { AnnotatedType } from "../Type/AnnotatedType.js";
import { ArrayType } from "../Type/ArrayType.js";
import type { BaseType } from "../Type/BaseType.js";
import { OptionalType } from "../Type/OptionalType.js";
import type { ReferenceType } from "../Type/ReferenceType.js";
import { RestType } from "../Type/RestType.js";

export class NamedTupleMemberNodeParser implements SubNodeParser {
    public constructor(protected childNodeParser: NodeParser) {}

    public supportsNode(node: TypeNode): boolean {
        return node.kind === SyntaxKind.NamedTupleMember;
    }

    public createType(node: NamedTupleMember, context: Context, reference?: ReferenceType): BaseType {
        const baseType = this.childNodeParser.createType(node.type, context, reference);

        if (baseType instanceof ArrayType && node.getChildAt(0).kind === SyntaxKind.DotDotDotToken) {
            return new RestType(baseType, node.name.text);
        }

        if (!baseType) {
            return baseType;
        }

        const annotated = new AnnotatedType(baseType, { title: node.name.text }, false);
        return node.questionToken ? new OptionalType(annotated) : annotated;
    }
}
