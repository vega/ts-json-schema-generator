import { SyntaxKind, type CanHaveModifiers } from "typescript/ast";

/**
 * Checks if given node has the given modifier.
 *
 * @param node     - The node to check.
 * @param modifier - The modifier to look for.
 * @return True if node has the modifier, false if not.
 */
export function hasModifier(node: CanHaveModifiers, modifier: SyntaxKind): boolean {
    const nodeModifiers = node.modifiers;
    if (!nodeModifiers) {
        return false;
    } else {
        return nodeModifiers.some((nodeModifier) => nodeModifier.kind === modifier);
    }
}

/**
 * Checks if given node is public. A node is public if it has the public modifier or has no modifiers at all.
 *
 * @param node - The node to check.
 * @return True if node is public, false if not.
 */
export function isPublic(node: CanHaveModifiers): boolean {
    return !(hasModifier(node, SyntaxKind.PrivateKeyword) || hasModifier(node, SyntaxKind.ProtectedKeyword));
}

/**
 * Checks if given node has the static modifier.
 *
 * @param node - The node to check.
 * @return True if node is static, false if not.
 */
export function isStatic(node: CanHaveModifiers): boolean {
    return hasModifier(node, SyntaxKind.StaticKeyword);
}
