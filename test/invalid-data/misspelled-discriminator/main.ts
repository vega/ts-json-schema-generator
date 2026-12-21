export type A = {
    type: "A";
    a: string;
};

export type B = {
    type: "B";
    b: string;
};

/**
 * @discriminator typo
 */
export type MyType = A | B;
