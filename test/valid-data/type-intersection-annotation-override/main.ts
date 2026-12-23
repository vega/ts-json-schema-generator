type A = {
    /**
     * Must start with a capital letter.
     * @pattern ^[A-Z]+[a-zA-Z0-9.]*$
     */
    name: string;
    package: "A" | "B" | "C";
};

export type MyType = A & {
    /**
     * Should override doc comment from A.
     * @pattern ^[a-zA-Z0-9._]*$
     */
    name?: string;
};
