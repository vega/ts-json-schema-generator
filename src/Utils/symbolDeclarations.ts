import type * as ts from "typescript/ast";
import type { Symbol as TsSymbol } from "typescript/sync";

/**
 * Returns the declaration nodes of a symbol.
 *
 * The TypeScript API only hands out handles to the declarations of a symbol. This resolves them to the actual nodes.
 */
export function getDeclarations(symbol: TsSymbol | undefined): ts.Declaration[] {
    if (!symbol) {
        return [];
    }

    return symbol.declarations
        .map((declaration) => declaration.resolve())
        .filter((declaration): declaration is ts.Declaration => declaration !== undefined);
}

/**
 * Returns the value declaration node of a symbol, if it has one.
 */
export function getValueDeclaration(symbol: TsSymbol | undefined): ts.Declaration | undefined {
    return symbol?.valueDeclaration?.resolve();
}
