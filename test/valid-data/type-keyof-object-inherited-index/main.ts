interface Base {
    [key: string]: number;
}

interface Derived extends Base {
    a: number;
}

export type MyKeys = keyof Derived;

export type MyObject = { [K in keyof Derived]: string };
