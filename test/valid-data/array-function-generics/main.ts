export function arrayGenerics<T>(a: T[], b: T[]): T[] {
    return [...a, ...b];
}
