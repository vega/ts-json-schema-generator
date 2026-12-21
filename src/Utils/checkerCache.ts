import {
    findAncestor,
    isInterfaceDeclaration,
    isTypeAliasDeclaration,
    isTypeReferenceNode,
    type Node,
} from "typescript/ast";
import type { API, APIRequestGenerator, Checker, Symbol as TsSymbol, Type } from "typescript/sync";

/**
 * Every request to the type checker is a round trip to the compiler process. The same nodes and symbols are looked
 * up many times, for example once for every instantiation of a generic type, so the results are cached per checker.
 */
interface CheckerCache {
    /**
     * The session of the program of the checker, which is the only public way to send several requests at once.
     */
    api?: API;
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

/**
 * The API must be the session that created the program of the checker. The API cannot check that.
 */
export function setCheckerApi(checker: Checker, api: API | undefined): void {
    if (api) {
        getCache(checker).api = api;
    }
}

/**
 * Whether `callAll` sends its calls in one round trip, so that asking for more than is needed can pay off.
 */
export function canBatch(checker: Checker): boolean {
    return !!getCache(checker).api;
}

type CheckerMethod<Args extends unknown[], Result> = ((...args: Args) => Result) & {
    gen(...args: Args): APIRequestGenerator<Result>;
};

/**
 * Calls a method of the checker once for each list of arguments, in one round trip if the checker has an API.
 */
export function callAll<Args extends unknown[], Result>(
    checker: Checker,
    method: CheckerMethod<Args, Result>,
    calls: readonly Args[],
): Result[] {
    const { api } = getCache(checker);

    return api && calls.length > 1
        ? api.batch(...calls.map((args) => method.gen(...args)))
        : calls.map((args) => method(...args));
}

function getReferencedTypeNames(declaration: Node): Node[] {
    const names: Node[] = [];

    const visit = (node: Node): void => {
        if (isTypeReferenceNode(node)) {
            names.push(node.typeName);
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

    if (parent && isTypeReferenceNode(parent)) {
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

export function getTypesAtLocation(checker: Checker, nodes: readonly Node[]): Type[] {
    const { typesAtLocation } = getCache(checker);
    const missing = nodes.filter((node) => !typesAtLocation.has(node));

    if (missing.length) {
        const types =
            missing.length === 1 ? [checker.getTypeAtLocation(missing[0])] : checker.getTypeAtLocation(missing);
        missing.forEach((node, index) => typesAtLocation.set(node, types[index]));
    }

    return nodes.map((node) => typesAtLocation.get(node)!);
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
