import { SyntaxKind, type KeywordTypeNode } from "typescript/ast";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { AnyType } from "../Type/AnyType.js";
import type { BaseType } from "../Type/BaseType.js";

export class AnyTypeNodeParser implements SubNodeParser {
    public supportsNode(node: KeywordTypeNode): boolean {
        return node.kind === SyntaxKind.AnyKeyword || node.kind === SyntaxKind.SymbolKeyword;
    }
    public createType(node: KeywordTypeNode, context: Context): BaseType {
        return new AnyType();
    }
}
