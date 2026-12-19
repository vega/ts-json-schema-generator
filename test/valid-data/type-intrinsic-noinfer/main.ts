interface Inner {
    count: number;
}

type Box<T> = {
    value: NoInfer<T>;
};

export interface MyObject {
    primitive: NoInfer<string>;
    union: NoInfer<"a" | "b">;
    object: NoInfer<Inner>;
    generic: Box<number | boolean>;
}
