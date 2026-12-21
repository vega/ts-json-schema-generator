import { SyntaxKind, type ArrayLiteralExpression } from "typescript/ast";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { TupleType } from "../Type/TupleType.js";

export class ArrayLiteralExpressionNodeParser implements SubNodeParser {
    public constructor(protected childNodeParser: NodeParser) {}

    public supportsNode(node: ArrayLiteralExpression): boolean {
        return node.kind === SyntaxKind.ArrayLiteralExpression;
    }

    public createType(node: ArrayLiteralExpression, context: Context): BaseType {
        const elements = node.elements.map((t) => this.childNodeParser.createType(t, context));
        return new TupleType(elements);
    }
}
