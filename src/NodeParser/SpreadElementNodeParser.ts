import { SyntaxKind, type SpreadElement } from "typescript/ast";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { RestType } from "../Type/RestType.js";

/**
 * Handles `...expr` inside an ArrayLiteralExpression.
 * Turns it into RestType so TupleTypeFormatter can emit correct JSON-Schema.
 */
export class SpreadElementNodeParser implements SubNodeParser {
    constructor(private readonly childNodeParser: NodeParser) {}

    supportsNode(node: SpreadElement): boolean {
        return node.kind === SyntaxKind.SpreadElement;
    }

    createType(node: SpreadElement, context: Context) {
        return new RestType(this.childNodeParser.createType(node.expression, context));
    }
}
