declare function literals(): Array<"a" | "b">;
declare function primitives(): Array<string | number>;
declare function wrap<T>(value: T): { value: T };

class Box<T> {
    public constructor(public value: T) {}
}

let count = 1;

const obj = {
    literals: literals(),
    primitives: primitives(),
    call: wrap(count),
    new: new Box(count),
};

export type MyType = typeof obj;
