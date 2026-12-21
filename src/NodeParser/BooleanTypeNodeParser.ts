import { SyntaxKind, type KeywordTypeNode } from "typescript/ast";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { BooleanType } from "../Type/BooleanType.js";

export class BooleanTypeNodeParser implements SubNodeParser {
    public supportsNode(node: KeywordTypeNode): boolean {
        return node.kind === SyntaxKind.BooleanKeyword;
    }
    public createType(node: KeywordTypeNode, context: Context): BaseType {
        return new BooleanType();
    }
}
