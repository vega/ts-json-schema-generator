import * as ts from "typescript/ast";
import { TypeFlags, type Checker } from "typescript/sync";
import type { NodeParser } from "../NodeParser.js";
import { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { SymbolType } from "../Type/SymbolType.js";
import { TupleType } from "../Type/TupleType.js";
import { UnionType } from "../Type/UnionType.js";
import type { TypeParser } from "../TypeParser.js";

export class CallExpressionParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
        protected typeParser: TypeParser,
    ) {}

    public supportsNode(node: ts.CallExpression): boolean {
        return node.kind === ts.SyntaxKind.CallExpression;
    }
    public createType(node: ts.CallExpression, context: Context): BaseType {
        const type = this.typeChecker.getTypeAtLocation(node);

        // FIXME: remove special case
        const firstTypeArgument = type.isTypeReference() ? this.typeChecker.getTypeArguments(type)[0] : undefined;
        if (firstTypeArgument?.isUnionType()) {
            return new TupleType([
                new UnionType(
                    firstTypeArgument
                        .getTypes()
                        .map((t) => new LiteralType(t.isLiteralType() ? (t.value as string | number | boolean) : "")),
                ),
            ]);
        }

        // A call expression like Symbol("entity") that resulted in a `unique symbol`
        if (type.flags === TypeFlags.UniqueESSymbol) {
            return new SymbolType();
        }

        // For funtions like <T>(type: T) => T, there won't be any reference to the original
        // type. Using type checker to infer the actual return type without mapping the whole
        // function and back referencing its generic type based on parameter index is a better
        // approach.
        return this.typeParser.createType(type, node, this.createSubContext(node, context));
    }

    protected createSubContext(node: ts.CallExpression, parentContext: Context): Context {
        const subContext = new Context(node);

        for (const arg of node.arguments) {
            const type = this.childNodeParser.createType(arg, parentContext);
            subContext.pushArgument(type);
        }
        return subContext;
    }
}
