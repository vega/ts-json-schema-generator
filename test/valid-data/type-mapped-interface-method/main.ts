export interface Functional {
    fun(): string;
    other(): number;

    /**
     * @hidden
     */
    hidden(): string;
}

export type MyType = {
    [Key in keyof Functional]: ReturnType<Functional[Key]>;
};

export type ReadonlyFunctional = Readonly<Functional>;
