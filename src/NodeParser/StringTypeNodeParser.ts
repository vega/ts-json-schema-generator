import { SyntaxKind, type KeywordTypeNode } from "typescript/ast";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { StringType } from "../Type/StringType.js";

export class StringTypeNodeParser implements SubNodeParser {
    public supportsNode(node: KeywordTypeNode): boolean {
        return node.kind === SyntaxKind.StringKeyword;
    }

    public createType(node: KeywordTypeNode, context: Context): BaseType {
        return new StringType();
    }
}
