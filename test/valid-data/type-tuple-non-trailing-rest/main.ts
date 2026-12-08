export type RestItems = number[];

export interface MyObject {
    middle: [string, ...number[], boolean];
    leading: [...string[], number];
    severalTrailing: [string, ...number[], boolean, null];
    named: [first: string, ...rest: number[], last: boolean];
    restRef: [string, ...RestItems, boolean];
    sameAsRest: [string, ...number[], number];
    uniform: [number, ...number[], number];
    trailingRest: [string, number?, ...boolean[]];
}
