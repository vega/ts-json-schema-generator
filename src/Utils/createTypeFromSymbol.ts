import * as ts from "typescript/ast";
import type { Symbol as TsSymbol } from "typescript/sync";
import { Context, type NodeParser } from "../NodeParser.js";
import { AnnotatedType } from "../Type/AnnotatedType.js";
import { AnyType } from "../Type/AnyType.js";
import { ArrayType } from "../Type/ArrayType.js";
import type { BaseType } from "../Type/BaseType.js";
import { StringType } from "../Type/StringType.js";
import { getDeclarations } from "./symbolDeclarations.js";

const invalidTypes: Record<number, boolean> = {
    [ts.SyntaxKind.ModuleDeclaration]: true,
    [ts.SyntaxKind.VariableDeclaration]: true,
};

/**
 * Returns the declaration of a symbol that describes its type.
 */
export function getTypeDeclaration(symbol: TsSymbol): ts.Declaration | undefined {
    return getDeclarations(symbol).filter((declaration) => !invalidTypes[declaration.kind])[0];
}

/**
 * Creates the type that a reference to the given symbol with the given type arguments stands for.
 *
 * @param symbol - The referenced symbol. It must not be an alias or a type parameter.
 * @param node - The node that references the symbol.
 * @param getArguments - Creates the types of the type arguments of the reference.
 * @return The created type, or `undefined` if the symbol has no declaration that describes a type.
 */
export function createTypeFromSymbol(
    childNodeParser: NodeParser,
    symbol: TsSymbol,
    node: ts.Node,
    getArguments: () => BaseType[],
): BaseType | undefined {
    // Wraps promise type to avoid resolving to a empty Object type.
    if (symbol.name === "Promise" || symbol.name === "PromiseLike") {
        // Promise without type resolves to Promise<any>
        return getArguments()[0] ?? new AnyType();
    }

    if (symbol.name === "Array" || symbol.name === "ReadonlyArray") {
        const type = getArguments()[0];

        return type === undefined ? new AnyType() : new ArrayType(type);
    }

    if (symbol.name === "Date") {
        return new AnnotatedType(new StringType(), { format: "date-time" }, false);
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

    const subContext = new Context(node);
    for (const argument of getArguments()) {
        subContext.pushArgument(argument);
    }

    return childNodeParser.createType(declaration, subContext);
}
