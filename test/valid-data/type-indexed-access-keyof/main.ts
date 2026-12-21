interface Types1 {
    String: string;
}

interface Types2 {
    String: string;
    Number: number;
}

type KnownType<T> = T[("String" | "Boolean") & keyof T];

type KnownTypeOrNumber<T> = T[("String" | "Boolean") & keyof T] | number;

export interface MyType {
    types1: Types1[keyof Types1];
    types2: Types2[keyof Types2];
    known: KnownType<Types2>;
    knownOrNumber: KnownTypeOrNumber<Types2>;
}
