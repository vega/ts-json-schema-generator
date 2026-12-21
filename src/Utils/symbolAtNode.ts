import { SyntaxKind, type Node } from "typescript/ast";
import { getSymbol, isRemoteNode, type Symbol as TsSymbol } from "typescript/sync";

/**
 * Looking up the symbol of a node is a request to the compiler. The most common kinds of nodes that never declare a
 * symbol are answered without asking it.
 */
const kindsWithoutSymbol = new Set<SyntaxKind>([
    SyntaxKind.QualifiedName,
    SyntaxKind.TypeReference,
    SyntaxKind.ExpressionWithTypeArguments,
    SyntaxKind.TypePredicate,
    SyntaxKind.TypeQuery,
    SyntaxKind.ArrayType,
    SyntaxKind.TupleType,
    SyntaxKind.OptionalType,
    SyntaxKind.RestType,
    SyntaxKind.UnionType,
    SyntaxKind.IntersectionType,
    SyntaxKind.ConditionalType,
    SyntaxKind.InferType,
    SyntaxKind.ParenthesizedType,
    SyntaxKind.ThisType,
    SyntaxKind.TypeOperator,
    SyntaxKind.IndexedAccessType,
    SyntaxKind.LiteralType,
    SyntaxKind.TemplateLiteralType,
    SyntaxKind.ImportType,
    SyntaxKind.ArrayLiteralExpression,
    SyntaxKind.ParenthesizedExpression,
    SyntaxKind.PrefixUnaryExpression,
    SyntaxKind.AsExpression,
    SyntaxKind.SatisfiesExpression,
    SyntaxKind.SpreadElement,
]);

/**
 * Whether the node has no symbol, known without asking the compiler. Nodes that are not part of a source file of a
 * program, like synthesized nodes, do not have a symbol.
 */
export function isWithoutSymbol(node: Node): boolean {
    // Tokens, like keywords, identifiers and literals, are never declarations.
    return node.kind < SyntaxKind.FirstNode || kindsWithoutSymbol.has(node.kind) || !isRemoteNode(node);
}

export function symbolAtNode(node: Node): TsSymbol | undefined {
    if (isWithoutSymbol(node)) {
        return undefined;
    }

    try {
        return getSymbol(node);
    } catch {
        return undefined;
    }
}
