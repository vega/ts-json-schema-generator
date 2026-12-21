import { SyntaxKind, type SatisfiesExpression } from "typescript/ast";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";

export class SatisfiesNodeParser implements SubNodeParser {
    public constructor(protected childNodeParser: NodeParser) {}

    public supportsNode(node: SatisfiesExpression): boolean {
        return node.kind === SyntaxKind.SatisfiesExpression;
    }
    public createType(node: SatisfiesExpression, context: Context): BaseType {
        return this.childNodeParser.createType(node.expression, context);
    }
}
