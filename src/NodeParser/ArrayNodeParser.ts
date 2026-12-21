import { SyntaxKind, type ArrayTypeNode } from "typescript/ast";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { ArrayType } from "../Type/ArrayType.js";
import type { BaseType } from "../Type/BaseType.js";

export class ArrayNodeParser implements SubNodeParser {
    public constructor(protected childNodeParser: NodeParser) {}

    public supportsNode(node: ArrayTypeNode): boolean {
        return node.kind === SyntaxKind.ArrayType;
    }

    public createType(node: ArrayTypeNode, context: Context): BaseType {
        return new ArrayType(this.childNodeParser.createType(node.elementType, context));
    }
}
