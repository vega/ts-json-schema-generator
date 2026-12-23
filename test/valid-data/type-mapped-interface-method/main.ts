export interface Functional {
    fun(): string;
}

export type MyType = {
    [Key in keyof Functional]: ReturnType<Functional[Key]>;
};
