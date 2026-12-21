export type A = {
    type: "A";
    a: string;
};

export type B = {
    type: "A";
    b?: string;
};

export type C = {
    type: string;
    c: string;
};

/**
 * @discriminator type
 */
export type MyType = A | B | C | null;
