export declare enum Declared {
    A = 3,
    B, // not counted in an ambient enum
}

export enum Enum {
    A, // = 0
    B = 1,
    C = true as any,
    D = "str" as any,
    E = null,
    F = 1 << 3,
    G, // = 9
    H = -2,
    I, // = -1
    J = Declared.A,
    K, // = 4
    L = "text",
    M = 0x10,
    N, // = 17
}
