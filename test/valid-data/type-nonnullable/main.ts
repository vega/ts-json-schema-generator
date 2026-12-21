export interface Obj {
    a: string;
}

export interface Derived extends Obj {}

type Foo = { foo: "a" | "b" };

export type MyType = {
    num: NonNullable<number | null>;
    str: NonNullable<string | undefined>;
    obj: NonNullable<Obj | null | undefined>;
    derived: NonNullable<Derived | null>;
    literals: NonNullable<"a" | "b">;
    literalsWithNull: NonNullable<"a" | "b" | null>;
    mixed: NonNullable<number | "a" | null | undefined>;
    indexed: (Partial<Foo> & Foo)["foo"];
};
