import { SyntaxKind, type KeywordTypeNode } from "typescript/ast";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { SymbolType } from "../Type/SymbolType.js";

export class SymbolTypeNodeParser implements SubNodeParser {
    public supportsNode(node: KeywordTypeNode): boolean {
        return node.kind === SyntaxKind.SymbolKeyword;
    }

    public createType(node: KeywordTypeNode, context: Context): BaseType {
        return new SymbolType();
    }
}
