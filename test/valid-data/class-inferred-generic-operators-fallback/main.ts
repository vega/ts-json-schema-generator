declare function value<T>(): T;

type Value = { a: string; b: number };

// The type parameter of the method is not bound, so the conditional type is described by both branches.
class Holder {
    obj = {
        get<U>() {
            return value<U extends string ? "str" : "other">();
        },
    };
}

// The index is an intersection that narrows to `"a"`, so the indexed access resolves to `string`.
class Index<T, K extends string> {
    v = value<T[K & keyof T]>();
}

// A mapped type that nests itself with growing type arguments ends in `any` after 10 levels.
class Grow<T> {
    m = value<{ [P in keyof T]: Grow<{ x: T }> }>();
}

export interface MyObject {
    holder: Holder;
    index: Index<Value, "a">;
    grow: Grow<{ a: 1 }>;
}
