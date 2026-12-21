import { getDeclarations } from "../Utils/symbolDeclarations.js";
import { SyntaxKind, type PropertyAccessExpression } from "typescript/ast";
import type { Checker } from "typescript/sync";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";

export class PropertyAccessExpressionParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
    ) {}

    public supportsNode(node: PropertyAccessExpression): boolean {
        return node.kind === SyntaxKind.PropertyAccessExpression;
    }

    public createType(node: PropertyAccessExpression, context: Context): BaseType {
        const type = this.typeChecker.getTypeAtLocation(node);
        return this.childNodeParser.createType(getDeclarations(type.getSymbol())[0], context);
    }
}
