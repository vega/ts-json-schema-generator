import { SyntaxKind, type Declaration, type Node } from "typescript/ast";
import type { Symbol as TsSymbol } from "typescript/sync";
import { Context, type NodeParser } from "../NodeParser.js";
import { AnnotatedType } from "../Type/AnnotatedType.js";
import { AnyType } from "../Type/AnyType.js";
import { ArrayType } from "../Type/ArrayType.js";
import type { BaseType } from "../Type/BaseType.js";
import { PreservedType } from "../Type/PreservedType.js";
import { StringType } from "../Type/StringType.js";
import { unwrapPreserved } from "./unwrapPreserved.js";

const invalidTypes: Record<number, boolean> = {
    [SyntaxKind.ModuleDeclaration]: true,
    [SyntaxKind.VariableDeclaration]: true,
};

/**
 * Resolving a declaration can fetch the whole syntax tree of its file, so only the declaration that is used is
 * resolved. The kind of a declaration is known without resolving it.
 */
export function getTypeDeclaration(symbol: TsSymbol): Declaration | undefined {
    for (const handle of symbol.declarations) {
        const declaration = invalidTypes[handle.kind] ? undefined : handle.resolve();
        if (declaration) {
            return declaration;
        }
    }

    return undefined;
}

/**
 * The symbol must not be an alias or a type parameter.
 */
export function createTypeFromSymbol(
    childNodeParser: NodeParser,
    symbol: TsSymbol,
    node: Node,
    getArguments: () => BaseType[],
    context?: Context,
): BaseType | undefined {
    // Wraps promise type to avoid resolving to a empty Object type.
    // A conditional has to see the promise itself, or every value extends `PromiseLike<unknown>`.
    if (symbol.name === "Promise" || symbol.name === "PromiseLike") {
        // Promise without type resolves to Promise<any>
        const schema = unwrapPreserved(getArguments()[0] ?? new AnyType());
        if (!context?.preservesPromises()) {
            return schema;
        }

        const declaration = getTypeDeclaration(symbol);
        if (!declaration) {
            return schema;
        }

        return new PreservedType(parseDeclaration(childNodeParser, declaration, node, getArguments, context), schema);
    }

    if (symbol.name === "Array" || symbol.name === "ReadonlyArray") {
        const type = getArguments()[0];

        return type === undefined ? new AnyType() : new ArrayType(type);
    }

    if (symbol.name === "Date") {
        const schema = new AnnotatedType(new StringType(), { format: "date-time" }, false);
        if (!context?.preservesPromises()) {
            return schema;
        }

        const declaration = getTypeDeclaration(symbol);
        if (!declaration) {
            return schema;
        }

        return new PreservedType(parseDeclaration(childNodeParser, declaration, node, getArguments, context), schema);
    }

    if (symbol.name === "RegExp") {
        return new AnnotatedType(new StringType(), { format: "regex" }, false);
    }

    if (symbol.name === "URL") {
        return new AnnotatedType(new StringType(), { format: "uri" }, false);
    }

    const declaration = getTypeDeclaration(symbol);
    if (!declaration) {
        return undefined;
    }

    return parseDeclaration(childNodeParser, declaration, node, getArguments, context);
}

function parseDeclaration(
    childNodeParser: NodeParser,
    declaration: Declaration,
    node: Node,
    getArguments: () => BaseType[],
    context?: Context,
): BaseType {
    const subContext = new Context(node);
    subContext.setPreservesPromises(context?.preservesPromises() ?? false);
    for (const argument of getArguments()) {
        subContext.pushArgument(argument);
    }

    return childNodeParser.createType(declaration, subContext);
}
