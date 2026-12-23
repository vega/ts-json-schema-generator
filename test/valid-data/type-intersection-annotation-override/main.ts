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
     * @title Name
     * @pattern ^[a-zA-Z0-9._]*$
     * @comment Later name
     * @id #name
     * @example "Ada"
     * @default "Ada"
     * @readOnly
     * @writeOnly
     * @contentMediaType text/plain
     * @contentEncoding 7bit
     */
    name?: string;
};
