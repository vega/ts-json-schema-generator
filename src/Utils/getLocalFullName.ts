import * as ts from "typescript/ast";

/**
 * Names most declarations from the syntax tree, which saves a request to the type checker. Returns `undefined` for
 * declarations whose fully qualified name has more parts, like the members of namespaces.
 */
export function getLocalFullName(node: ts.Node): string | undefined {
    const parent = node.parent as ts.Node | undefined;
    const name = (node as ts.Node & { name?: ts.Node }).name;

    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
        if (name && ts.isIdentifier(name)) {
            return name.text;
        }

        if (parent && ts.isVariableDeclaration(parent)) {
            return ts.isIdentifier(parent.name) ? parent.name.text : undefined;
        }

        // The name that the type checker gives to callbacks.
        return parent && (ts.isCallExpression(parent) || ts.isNewExpression(parent))
            ? "(Anonymous function)"
            : undefined;
    }

    if (!parent || !ts.isSourceFile(parent)) {
        return undefined;
    }

    return name && ts.isIdentifier(name) ? name.text : undefined;
}
