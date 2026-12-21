import { getValueDeclaration } from "../Utils/symbolDeclarations.js";
import { getCombinedNodeFlags, isVariableDeclaration, NodeFlags, SyntaxKind, type Identifier } from "typescript/ast";
import type { Checker } from "typescript/sync";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { UnknownNodeError } from "../Error/Errors.js";

/**
 * Resolves identifiers whose value is a compile-time constant
 */
export class IdentifierNodeParser implements SubNodeParser {
    constructor(
        private readonly childNodeParser: NodeParser,
        private readonly checker: Checker,
    ) {}

    supportsNode(node: Identifier): boolean {
        return node.kind === SyntaxKind.Identifier;
    }

    createType(node: Identifier, context: Context): BaseType {
        const symbol = this.checker.getSymbolAtLocation(node);
        if (!symbol) {
            throw new UnknownNodeError(node);
        }

        const decl = getValueDeclaration(symbol);
        if (decl && isVariableDeclaration(decl) && decl.initializer && getCombinedNodeFlags(decl) & NodeFlags.Const) {
            return this.childNodeParser.createType(decl.initializer, context);
        }

        throw new UnknownNodeError(node);
    }
}
