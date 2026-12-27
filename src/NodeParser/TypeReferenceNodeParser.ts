import { SyntaxKind, type TypeReferenceNode } from "typescript/ast";
import { SymbolFlags, type Checker } from "typescript/sync";
import { ExpectationFailedError } from "../Error/Errors.js";
import { Context, type NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { AnyType } from "../Type/AnyType.js";
import type { BaseType } from "../Type/BaseType.js";
import { UnknownType } from "../Type/UnknownType.js";
import { createTypeFromSymbol, getTypeDeclaration } from "../Utils/createTypeFromSymbol.js";
import { getAliasedSymbol, getSymbolAtLocation } from "../Utils/checkerCache.js";
import { unwrapPreserved } from "../Utils/unwrapPreserved.js";

export class TypeReferenceNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
    ) {}

    public supportsNode(node: TypeReferenceNode): boolean {
        return node.kind === SyntaxKind.TypeReference;
    }

    public createType(node: TypeReferenceNode, context: Context): BaseType {
        const typeSymbol = getSymbolAtLocation(this.typeChecker, node.typeName);

        if (!typeSymbol) {
            throw new ExpectationFailedError("Could not find the symbol of the type reference", node);
        }

        if (typeSymbol.flags & SymbolFlags.Alias) {
            const aliasedSymbol = getAliasedSymbol(this.typeChecker, typeSymbol);
            const declaration = getTypeDeclaration(aliasedSymbol);

            if (!declaration) {
                // fallback for bun.sh
                return new AnyType();
            }

            return this.childNodeParser.createType(declaration, this.createSubContext(node, context));
        }

        if (typeSymbol.flags & SymbolFlags.TypeParameter) {
            const argument = context.getArgument(typeSymbol.name) ?? new UnknownType(true);
            return context.preservesPromises() ? argument : unwrapPreserved(argument);
        }

        const argumentContext = context.withPreservedPromises();
        const type = createTypeFromSymbol(
            this.childNodeParser,
            typeSymbol,
            node,
            () =>
                (node.typeArguments ?? []).map((typeArg) => this.childNodeParser.createType(typeArg, argumentContext)),
            context,
        );

        if (!type) {
            throw new ExpectationFailedError("Could not find a declaration for the type reference", node);
        }

        return type;
    }

    protected createSubContext(node: TypeReferenceNode, parentContext: Context): Context {
        const subContext = new Context(node);
        subContext.setPreservesPromises(parentContext.preservesPromises());

        if (node.typeArguments?.length) {
            const argumentContext = parentContext.withPreservedPromises();
            for (const typeArg of node.typeArguments) {
                subContext.pushArgument(this.childNodeParser.createType(typeArg, argumentContext));
            }
        }

        return subContext;
    }
}
