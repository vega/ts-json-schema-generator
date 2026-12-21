import type { NodeParser } from "../NodeParser.js";
import { SyntaxKind, type AsExpression } from "typescript/ast";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";

export class AsExpressionNodeParser implements SubNodeParser {
    public constructor(protected childNodeParser: NodeParser) {}

    public supportsNode(node: AsExpression): boolean {
        return node.kind === SyntaxKind.AsExpression;
    }
    public createType(node: AsExpression, context: Context): BaseType {
        // only implement `as const` for now where we just ignore the as expression
        return this.childNodeParser.createType(node.expression, context);
    }
}
