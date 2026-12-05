import type * as ts from "typescript/ast";
import type { Checker, Symbol as TsSymbol } from "typescript/sync";

/**
 * Every request to the type checker is a round trip to the compiler process. The same nodes and symbols are looked
 * up many times, for example once for every instantiation of a generic type, so the results are cached per checker.
 */
interface CheckerCache {
    symbolsAtLocation: WeakMap<ts.Node, TsSymbol | undefined>;
    aliasedSymbols: WeakMap<TsSymbol, TsSymbol>;
    fullyQualifiedNames: WeakMap<TsSymbol, string>;
}

const caches = new WeakMap<Checker, CheckerCache>();

function getCache(checker: Checker): CheckerCache {
    let cache = caches.get(checker);

    if (!cache) {
        cache = { symbolsAtLocation: new WeakMap(), aliasedSymbols: new WeakMap(), fullyQualifiedNames: new WeakMap() };
        caches.set(checker, cache);
    }

    return cache;
}

/**
 * Cached version of `checker.getSymbolAtLocation(node)`.
 */
export function getSymbolAtLocation(checker: Checker, node: ts.Node): TsSymbol | undefined {
    const { symbolsAtLocation } = getCache(checker);

    if (symbolsAtLocation.has(node)) {
        return symbolsAtLocation.get(node);
    }

    const symbol = checker.getSymbolAtLocation(node);
    symbolsAtLocation.set(node, symbol);

    return symbol;
}

/**
 * Cached version of `checker.getAliasedSymbol(symbol)`.
 */
export function getAliasedSymbol(checker: Checker, symbol: TsSymbol): TsSymbol {
    const { aliasedSymbols } = getCache(checker);
    let aliasedSymbol = aliasedSymbols.get(symbol);

    if (!aliasedSymbol) {
        aliasedSymbol = checker.getAliasedSymbol(symbol);
        aliasedSymbols.set(symbol, aliasedSymbol);
    }

    return aliasedSymbol;
}

/**
 * Cached version of `checker.getFullyQualifiedName(symbol)`.
 */
export function getFullyQualifiedName(checker: Checker, symbol: TsSymbol): string {
    const { fullyQualifiedNames } = getCache(checker);
    let name = fullyQualifiedNames.get(symbol);

    if (name === undefined) {
        name = checker.getFullyQualifiedName(symbol);
        fullyQualifiedNames.set(symbol, name);
    }

    return name;
}
