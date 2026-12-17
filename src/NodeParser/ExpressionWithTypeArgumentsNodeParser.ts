import * as ts from "typescript/ast";
import { SymbolFlags } from "typescript/sync";
import type { Checker } from "typescript/sync";
import { ExpectationFailedError } from "../Error/Errors.js";
import type { NodeParser } from "../NodeParser.js";
import { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { getDeclarations } from "../Utils/symbolDeclarations.js";
import { getAliasedSymbol, getSymbolAtLocation } from "../Utils/checkerCache.js";

export class ExpressionWithTypeArgumentsNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
    ) {}

    public supportsNode(node: ts.ExpressionWithTypeArguments): boolean {
        return node.kind === ts.SyntaxKind.ExpressionWithTypeArguments;
    }
    public createType(node: ts.ExpressionWithTypeArguments, context: Context): BaseType {
        const typeSymbol = getSymbolAtLocation(this.typeChecker, node.expression);
        if (!typeSymbol) {
            throw new ExpectationFailedError("Could not find the symbol of the expression", node);
        }
        if (typeSymbol.flags & SymbolFlags.Alias) {
            const aliasedSymbol = getAliasedSymbol(this.typeChecker, typeSymbol);
            return this.childNodeParser.createType(
                getDeclarations(aliasedSymbol)[0],
                this.createSubContext(node, context),
            );
        } else if (typeSymbol.flags & SymbolFlags.TypeParameter) {
            return context.getArgument(typeSymbol.name);
        } else {
            return this.childNodeParser.createType(
                getDeclarations(typeSymbol)[0],
                this.createSubContext(node, context),
            );
        }
    }

    protected createSubContext(node: ts.ExpressionWithTypeArguments, parentContext: Context): Context {
        const subContext = new Context(node);
        if (node.typeArguments?.length) {
            node.typeArguments.forEach((typeArg) => {
                const type = this.childNodeParser.createType(typeArg, parentContext);
                subContext.pushArgument(type);
            });
        }
        return subContext;
    }
}
