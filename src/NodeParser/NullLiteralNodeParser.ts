import { SyntaxKind, type NullLiteral } from "typescript/ast";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { NullType } from "../Type/NullType.js";

export class NullLiteralNodeParser implements SubNodeParser {
    public supportsNode(node: NullLiteral): boolean {
        return node.kind === SyntaxKind.NullKeyword;
    }
    public createType(node: NullLiteral, context: Context): BaseType {
        return new NullType();
    }
}
