interface User {
    name: string;
    age: number;
}

export type Common = ("a" | "b" | "c") & ("b" | "c" | "d");
export type Narrowed = string & ("a" | "b");
export type NarrowedNumber = number & (1 | 2);
export type Disjoint = ("a" | "b") & ("c" | "d");
export type Prefixed = { [K in keyof User as `user_${K & string}`]: User[K] };
export type Capitalized = { [K in keyof User as `get${Capitalize<K & string>}`]: User[K] };

export interface MyObject {
    common: Common;
    narrowed: Narrowed;
    narrowedNumber: NarrowedNumber;
    prefixed: Prefixed;
    capitalized: Capitalized;
}
