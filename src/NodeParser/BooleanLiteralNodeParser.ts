import { SyntaxKind, type BooleanLiteral } from "typescript/ast";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { LiteralType } from "../Type/LiteralType.js";

export class BooleanLiteralNodeParser implements SubNodeParser {
    public supportsNode(node: BooleanLiteral): boolean {
        return node.kind === SyntaxKind.TrueKeyword || node.kind === SyntaxKind.FalseKeyword;
    }
    public createType(node: BooleanLiteral, context: Context): BaseType {
        return new LiteralType(node.kind === SyntaxKind.TrueKeyword);
    }
}
