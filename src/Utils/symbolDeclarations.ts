import type { Declaration, SyntaxKind } from "typescript/ast";
import type { Symbol as TsSymbol } from "typescript/sync";

/**
 * The TypeScript API only hands out handles to the declarations of a symbol. This resolves them to the nodes.
 */
export function getDeclarations(symbol: TsSymbol | undefined): Declaration[] {
    if (!symbol) {
        return [];
    }

    return symbol.declarations
        .map((declaration) => declaration.resolve())
        .filter((declaration): declaration is Declaration => declaration !== undefined);
}

/**
 * Resolves the declarations of a symbol whose kind is listed, without resolving the other declarations.
 */
export function getDeclarationsOfKinds(symbol: TsSymbol | undefined, kinds: readonly SyntaxKind[]): Declaration[] {
    if (!symbol) {
        return [];
    }

    const declarations: Declaration[] = [];
    for (const handle of symbol.declarations) {
        if (!kinds.includes(handle.kind)) {
            continue;
        }
        const declaration = handle.resolve();
        if (declaration) {
            declarations.push(declaration);
        }
    }
    return declarations;
}

export function getValueDeclaration(symbol: TsSymbol | undefined): Declaration | undefined {
    return symbol?.valueDeclaration?.resolve();
}
