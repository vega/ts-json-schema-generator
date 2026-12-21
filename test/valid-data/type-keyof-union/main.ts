interface A {
    kind: "a";
    x: number;
}

interface B {
    kind: "b";
    y: string;
}

export interface MyType {
    keys: keyof (A | B);
    omitted: Omit<A | B, "x">;
    partial: Partial<A | B>;
}
