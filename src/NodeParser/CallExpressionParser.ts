import { SyntaxKind, type CallExpression } from "typescript/ast";
import type { Checker } from "typescript/sync";
import type { NodeParser } from "../NodeParser.js";
import { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import type { TypeParser } from "../TypeParser.js";

export class CallExpressionParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
        protected typeParser: TypeParser,
    ) {}

    public supportsNode(node: CallExpression): boolean {
        return node.kind === SyntaxKind.CallExpression;
    }
    public createType(node: CallExpression, context: Context): BaseType {
        const type = this.typeChecker.getTypeAtLocation(node);

        // For funtions like <T>(type: T) => T, there won't be any reference to the original
        // type. Using type checker to infer the actual return type without mapping the whole
        // function and back referencing its generic type based on parameter index is a better
        // approach.
        return this.typeParser.createType(type, node, new Context(node));
    }
}
