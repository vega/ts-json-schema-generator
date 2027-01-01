import { SyntaxKind, type ImportTypeNode } from "typescript/ast";
import { SymbolFlags, type Checker } from "typescript/sync";
import { Context, type NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { getDeclarations } from "../Utils/symbolDeclarations.js";

export class ImportTypeNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
    ) {}

    public supportsNode(node: ImportTypeNode): boolean {
        return node.kind === SyntaxKind.ImportType;
    }

    public createType(node: ImportTypeNode, context: Context): BaseType {
        // Resolve the symbol from the qualifier (e.g., `MyType` in `import("./module").MyType`)
        const symbolLocation = node.qualifier ?? node;
        const typeSymbol = this.typeChecker.getSymbolAtLocation(symbolLocation)!;

        // Handle transitive re-exports
        if (typeSymbol.flags & SymbolFlags.Alias) {
            const aliasedSymbol = this.typeChecker.getAliasedSymbol(typeSymbol);
            return this.childNodeParser.createType(
                getDeclarations(aliasedSymbol)[0],
                this.createSubContext(node, context),
            );
        }

        return this.childNodeParser.createType(getDeclarations(typeSymbol)[0], this.createSubContext(node, context));
    }

    protected createSubContext(node: ImportTypeNode, parentContext: Context): Context {
        const subContext = new Context(node);
        subContext.setPreservesPromises(parentContext.preservesPromises());
        if (node.typeArguments?.length) {
            for (const typeArg of node.typeArguments) {
                subContext.pushArgument(this.childNodeParser.createType(typeArg, parentContext));
            }
        }
        return subContext;
    }
}
