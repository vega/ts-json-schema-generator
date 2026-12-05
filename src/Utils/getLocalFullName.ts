import * as ts from "typescript/ast";

/**
 * Returns the fully qualified name of a declaration if it is known from the syntax tree, without the name of the
 * module that contains the declaration.
 *
 * That is the case for named declarations at the top level of a source file, like interfaces and type aliases, and
 * for functions that are assigned to a variable. That makes it possible to name most declarations without asking the
 * type checker, which is a request to the compiler process. The names of other declarations, like the members of
 * namespaces, are not known and `undefined` is returned for them.
 */
export function getLocalFullName(node: ts.Node): string | undefined {
    const parent = node.parent as ts.Node | undefined;
    const name = (node as ts.Node & { name?: ts.Node }).name;

    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
        if (name && ts.isIdentifier(name)) {
            return name.text;
        }

        // Functions without a name are named after the variable that they are assigned to.
        if (parent && ts.isVariableDeclaration(parent)) {
            return ts.isIdentifier(parent.name) ? parent.name.text : undefined;
        }

        // Callbacks are the most common functions without a name.
        return parent && (ts.isCallExpression(parent) || ts.isNewExpression(parent))
            ? "(Anonymous function)"
            : undefined;
    }

    if (!parent || !ts.isSourceFile(parent)) {
        return undefined;
    }

    return name && ts.isIdentifier(name) ? name.text : undefined;
}
