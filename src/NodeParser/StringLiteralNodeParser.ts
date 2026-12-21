import { SyntaxKind, type StringLiteral } from "typescript/ast";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { LiteralType } from "../Type/LiteralType.js";

export class StringLiteralNodeParser implements SubNodeParser {
    public supportsNode(node: StringLiteral): boolean {
        return node.kind === SyntaxKind.StringLiteral;
    }
    public createType(node: StringLiteral, context: Context): BaseType {
        return new LiteralType(node.text);
    }
}
