import { SyntaxKind, type NumericLiteral } from "typescript/ast";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { LiteralType } from "../Type/LiteralType.js";

export class NumberLiteralNodeParser implements SubNodeParser {
    public supportsNode(node: NumericLiteral): boolean {
        return node.kind === SyntaxKind.NumericLiteral;
    }
    public createType(node: NumericLiteral, context: Context): BaseType {
        return new LiteralType(Number.parseFloat(node.text));
    }
}
