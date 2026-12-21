import { SyntaxKind, type NewExpression } from "typescript/ast";
import type { Checker } from "typescript/sync";
import type { NodeParser } from "../NodeParser.js";
import { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import type { TypeParser } from "../TypeParser.js";

export class NewExpressionParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
        protected typeParser: TypeParser,
    ) {}

    public supportsNode(node: NewExpression): boolean {
        return node.kind === SyntaxKind.NewExpression;
    }

    public createType(node: NewExpression, context: Context): BaseType {
        const type = this.typeChecker.getTypeAtLocation(node);

        return this.typeParser.createType(type, node, new Context(node));
    }
}
