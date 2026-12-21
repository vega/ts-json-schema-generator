import {
    isArrowFunction,
    isCallExpression,
    isFunctionExpression,
    isIdentifier,
    isNewExpression,
    isSourceFile,
    isVariableDeclaration,
    type Node,
} from "typescript/ast";

/**
 * Names most declarations from the syntax tree, which saves a request to the type checker. Returns `undefined` for
 * declarations whose fully qualified name has more parts, like the members of namespaces.
 */
export function getLocalFullName(node: Node): string | undefined {
    const parent = node.parent as Node | undefined;
    const name = (node as Node & { name?: Node }).name;

    if (isArrowFunction(node) || isFunctionExpression(node)) {
        if (name && isIdentifier(name)) {
            return name.text;
        }

        if (parent && isVariableDeclaration(parent)) {
            return isIdentifier(parent.name) ? parent.name.text : undefined;
        }

        // The name that the type checker gives to callbacks.
        return parent && (isCallExpression(parent) || isNewExpression(parent)) ? "(Anonymous function)" : undefined;
    }

    if (!parent || !isSourceFile(parent)) {
        return undefined;
    }

    return name && isIdentifier(name) ? name.text : undefined;
}
