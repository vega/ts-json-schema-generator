export function uniqueArray<T>(array: readonly T[]): T[] {
    const seen = new Set<T>();
    const result: T[] = [];
    for (const value of array) {
        // Drops NaN like the indexOf filter that this replaces, which never finds NaN.
        if (!seen.has(value) && !Number.isNaN(value)) {
            seen.add(value);
            result.push(value);
        }
    }
    return result;
}
