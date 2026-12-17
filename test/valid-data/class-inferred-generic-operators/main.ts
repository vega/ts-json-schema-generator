declare function value<T>(): T;

class Box<T extends object, K extends keyof T = keyof T> {
    keys = Object.keys({}) as (keyof T)[];
    value = value<T[K]>();
    conditional = value<T extends { a: string } ? "has-a" : "no-a">();
    mapped = value<{ [P in keyof T]?: T[P][] }>();
    picked = value<Pick<T, keyof T>>();
}

type Value = { a: string; b: number };

export interface MyObject {
    box: Box<Value>;
    narrow: Box<Value, "b">;
    other: Box<{ c: boolean }>;
}
