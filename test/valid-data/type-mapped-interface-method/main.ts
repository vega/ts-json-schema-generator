export interface Functional {
    fun(): string;

    /**
     * @hidden
     */
    hidden(): string;
}

export type MyType = {
    [Key in keyof Functional]: ReturnType<Functional[Key]>;
};
