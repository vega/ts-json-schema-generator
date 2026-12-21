type Box = { a: string; b: number };

export interface MyObject {
    wrapped: NoInfer<Box>;
    simple: NoInfer<string>;
    union: NoInfer<string | number>;
}
