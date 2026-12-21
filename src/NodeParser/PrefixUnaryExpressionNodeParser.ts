import { SyntaxKind, type PrefixUnaryExpression } from "typescript/ast";
import { ExpectationFailedError } from "../Error/Errors.js";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { LiteralType } from "../Type/LiteralType.js";

export class PrefixUnaryExpressionNodeParser implements SubNodeParser {
    public constructor(protected childNodeParser: NodeParser) {}

    public supportsNode(node: PrefixUnaryExpression): boolean {
        return node.kind === SyntaxKind.PrefixUnaryExpression;
    }

    public createType(node: PrefixUnaryExpression, context: Context): BaseType {
        const operand = this.childNodeParser.createType(node.operand, context);

        if (operand instanceof LiteralType) {
            switch (node.operator) {
                case SyntaxKind.PlusToken:
                    return new LiteralType(+operand.getValue());
                case SyntaxKind.MinusToken:
                    return new LiteralType(-Number(operand.getValue()));
                case SyntaxKind.TildeToken:
                    return new LiteralType(~operand.getValue());
                case SyntaxKind.ExclamationToken:
                    return new LiteralType(!operand.getValue());
                case SyntaxKind.PlusPlusToken:
                case SyntaxKind.MinusMinusToken:
                    break;
            }

            throw new ExpectationFailedError("Unsupported prefix unary operator", node);
        }

        throw new ExpectationFailedError(
            `Expected operand to be "LiteralType" but is "${operand ? operand.constructor.name : operand}"`,
            node,
        );
    }
}
