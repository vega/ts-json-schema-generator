import { SyntaxKind, type ParenthesizedTypeNode } from "typescript/ast";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";

export class ParenthesizedNodeParser implements SubNodeParser {
    public constructor(protected childNodeParser: NodeParser) {}

    public supportsNode(node: ParenthesizedTypeNode): boolean {
        return node.kind === SyntaxKind.ParenthesizedType;
    }
    public createType(node: ParenthesizedTypeNode, context: Context): BaseType {
        return this.childNodeParser.createType(node.type, context);
    }
}
