import * as ts from "typescript/ast";
import { getSymbol, isRemoteNode, type Symbol as TsSymbol } from "typescript/sync";

/**
 * Kinds of nodes that never declare a symbol. Looking up the symbol of a node is a request to the compiler, so the
 * most common kinds of type nodes and expressions are answered without asking it.
 */
const kindsWithoutSymbol = new Set<ts.SyntaxKind>([
    ts.SyntaxKind.QualifiedName,
    ts.SyntaxKind.TypeReference,
    ts.SyntaxKind.ExpressionWithTypeArguments,
    ts.SyntaxKind.TypePredicate,
    ts.SyntaxKind.TypeQuery,
    ts.SyntaxKind.ArrayType,
    ts.SyntaxKind.TupleType,
    ts.SyntaxKind.OptionalType,
    ts.SyntaxKind.RestType,
    ts.SyntaxKind.UnionType,
    ts.SyntaxKind.IntersectionType,
    ts.SyntaxKind.ConditionalType,
    ts.SyntaxKind.InferType,
    ts.SyntaxKind.ParenthesizedType,
    ts.SyntaxKind.ThisType,
    ts.SyntaxKind.TypeOperator,
    ts.SyntaxKind.IndexedAccessType,
    ts.SyntaxKind.LiteralType,
    ts.SyntaxKind.TemplateLiteralType,
    ts.SyntaxKind.ImportType,
    ts.SyntaxKind.ArrayLiteralExpression,
    ts.SyntaxKind.ParenthesizedExpression,
    ts.SyntaxKind.PrefixUnaryExpression,
    ts.SyntaxKind.AsExpression,
    ts.SyntaxKind.SatisfiesExpression,
    ts.SyntaxKind.SpreadElement,
]);

/**
 * Returns the symbol that the given node declares, if any.
 *
 * Nodes that are not part of a source file of a program (for example synthesized nodes) do not have a symbol.
 */
export function symbolAtNode(node: ts.Node): TsSymbol | undefined {
    // Tokens, like keywords, identifiers and literals, are never declarations.
    if (node.kind < ts.SyntaxKind.FirstNode || kindsWithoutSymbol.has(node.kind) || !isRemoteNode(node)) {
        return undefined;
    }

    try {
        return getSymbol(node);
    } catch {
        return undefined;
    }
}
