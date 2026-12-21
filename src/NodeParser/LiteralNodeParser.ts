import { SyntaxKind, type LiteralTypeNode } from "typescript/ast";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";

export class LiteralNodeParser implements SubNodeParser {
    public constructor(protected childNodeParser: NodeParser) {}

    public supportsNode(node: LiteralTypeNode): boolean {
        return node.kind === SyntaxKind.LiteralType;
    }
    public createType(node: LiteralTypeNode, context: Context): BaseType {
        return this.childNodeParser.createType(node.literal, context);
    }
}
