/**
 * Symbol keys, such as `[Symbol.iterator]`, have internal names like `__@iterator@123` that differ between runs, and
 * JSON cannot express them.
 */
export function isSymbolKey(name: string): boolean {
    return name.startsWith("__@");
}
