declare const key: unique symbol;
const name = "computed";

interface MyInterface {
    plain: string;
    [Symbol.iterator]: number;
    [key]: string;
    [name]: boolean;
}

class MyClass {
    plain: string = "";
    [Symbol.toStringTag]: string = "MyClass";
    [key]: number = 1;
}

export interface MyObject {
    interface: MyInterface;
    class: MyClass;
    literal: {
        plain: string;
        [Symbol.iterator](): IterableIterator<string>;
        [key]?: string;
    };
}
