interface Base {
    name: string;
}
export interface Node extends Base {
    children: Child[];
}
interface Child {
    patch: Partial<Node>;
    keys: keyof Node;
    all: keyof (Node & { extra: number });
    shared: keyof (Node | { name: string });
}

export interface A {
    m: keyof B;
    x: string;
    y?: number;
}
interface B {
    f: Exclude<keyof A, "m">;
}
export interface Root {
    b: B;
}

export type Inline = {
    patch: { [K in keyof Inline]?: Inline[K] };
    value: string;
};

export interface Dictionary {
    [key: string]: unknown;
    key: keyof Dictionary;
    patch: Partial<Dictionary>;
}

interface ShapeBase {
    kind: Shape["kind"];
}
interface Point extends ShapeBase {
    kind: "point";
}
type Shape<T = Point> = T | { kind: "circle" };
export type Drawing = Shape;
