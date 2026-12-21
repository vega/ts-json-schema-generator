import {
    findAncestor,
    isExpressionWithTypeArguments,
    isInterfaceDeclaration,
    isTypeAliasDeclaration,
    isTypeReferenceNode,
    type Node,
} from "typescript/ast";
import type { Checker, Symbol as TsSymbol, Type } from "typescript/sync";

/**
 * Every request to the type checker is a round trip to the compiler process. The same nodes and symbols are looked
 * up many times, for example once for every instantiation of a generic type, so the results are cached per checker.
 */
interface CheckerCache {
    symbolsAtLocation: WeakMap<Node, TsSymbol | undefined>;
    typesAtLocation: WeakMap<Node, Type>;
    aliasedSymbols: WeakMap<TsSymbol, TsSymbol>;
    fullyQualifiedNames: WeakMap<TsSymbol, string>;
}

const caches = new WeakMap<Checker, CheckerCache>();

function getCache(checker: Checker): CheckerCache {
    let cache = caches.get(checker);

    if (!cache) {
        cache = {
            symbolsAtLocation: new WeakMap(),
            typesAtLocation: new WeakMap(),
            aliasedSymbols: new WeakMap(),
            fullyQualifiedNames: new WeakMap(),
        };
        caches.set(checker, cache);
    }

    return cache;
}

function getReferencedTypeNames(declaration: Node): Node[] {
    const names: Node[] = [];

    const visit = (node: Node): void => {
        if (isTypeReferenceNode(node)) {
            names.push(node.typeName);
        } else if (isExpressionWithTypeArguments(node)) {
            names.push(node.expression);
        }

        node.forEachChild(visit);
    };
    visit(declaration);

    return names;
}

/**
 * Most lookups are for the names of type references. The types that a declaration refers to are usually all needed,
 * so the names of all type references of an interface or type alias are looked up with a single request.
 */
export function getSymbolAtLocation(checker: Checker, node: Node): TsSymbol | undefined {
    const { symbolsAtLocation } = getCache(checker);

    if (symbolsAtLocation.has(node)) {
        return symbolsAtLocation.get(node);
    }

    const parent = node.parent as Node | undefined;
    let nodes = [node];

    if (parent && (isTypeReferenceNode(parent) || isExpressionWithTypeArguments(parent))) {
        const declaration = findAncestor(
            parent,
            (ancestor) => isInterfaceDeclaration(ancestor) || isTypeAliasDeclaration(ancestor),
        );

        if (declaration) {
            nodes = [
                node,
                ...getReferencedTypeNames(declaration).filter((name) => name !== node && !symbolsAtLocation.has(name)),
            ];
        }
    }

    const symbols = checker.getSymbolAtLocation(nodes);
    nodes.forEach((name, index) => symbolsAtLocation.set(name, symbols[index]));

    return symbols[0];
}

export function getTypeAtLocation(checker: Checker, node: Node): Type {
    const { typesAtLocation } = getCache(checker);
    let type = typesAtLocation.get(node);

    if (!type) {
        type = checker.getTypeAtLocation(node);
        typesAtLocation.set(node, type);
    }

    return type;
}

export function getAliasedSymbol(checker: Checker, symbol: TsSymbol): TsSymbol {
    const { aliasedSymbols } = getCache(checker);
    let aliasedSymbol = aliasedSymbols.get(symbol);

    if (!aliasedSymbol) {
        aliasedSymbol = checker.getAliasedSymbol(symbol);
        aliasedSymbols.set(symbol, aliasedSymbol);
    }

    return aliasedSymbol;
}

export function getFullyQualifiedName(checker: Checker, symbol: TsSymbol): string {
    const { fullyQualifiedNames } = getCache(checker);
    let name = fullyQualifiedNames.get(symbol);

    if (name === undefined) {
        name = checker.getFullyQualifiedName(symbol);
        fullyQualifiedNames.set(symbol, name);
    }

    return name;
}
