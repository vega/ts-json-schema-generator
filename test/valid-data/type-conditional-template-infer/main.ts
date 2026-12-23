type FirstKey<Path extends string> = Path extends `${infer Key}.${string}` ? Key : Path;
type RestPath<Path extends string> = Path extends `${string}.${infer Rest}` ? Rest : never;
type Split<Path extends string> = Path extends `${infer Head}.${infer Rest}` ? [Head, Rest] : never;
type Numeric<Text extends string> = Text extends `${infer Value extends number}` ? Value : never;

export interface MyType {
    first: FirstKey<"c.c1">;
    plain: FirstKey<"name">;
    rest: RestPath<"c.c1">;
    split: Split<"c.c1">;
    numeric: Numeric<"12">;
    union: FirstKey<"a" | "c.c1">;
}
