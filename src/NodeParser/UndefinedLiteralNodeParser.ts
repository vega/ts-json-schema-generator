import { SyntaxKind, type KeywordTypeNode } from "typescript/ast";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { NullType } from "../Type/NullType.js";

export class UndefinedLiteralNodeParser implements SubNodeParser {
    public supportsNode(node: KeywordTypeNode): boolean {
        return node.kind === SyntaxKind.UndefinedKeyword;
    }
    public createType(node: KeywordTypeNode, context: Context): BaseType {
        return new NullType();
    }
}
