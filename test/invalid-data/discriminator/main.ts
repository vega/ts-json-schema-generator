/**
 * @discriminator name
 */
export interface NotAUnion {
    name: string;
}

export type A = {
    type: "A";
    a: string;
};

export type B = {
    type: "A";
    b: string;
};

// tests #1494 bug: the schema of members that all have the same kind accepted nothing
/**
 * @discriminator type
 */
export type SameKind = A | B;

/**
 * @discriminator typo
 */
export type MisspelledProperty = A | B;

/**
 * @discriminator typo
 */
export type MisspelledSingleMember = A | null;

export type C = {
    kind: string;
    c: string;
};

export type D = {
    kind: number;
    d: string;
};

/**
 * @discriminator kind
 */
export type NoLiterals = C | D;

/**
 * @discriminator
 */
export type EmptyTag = A | B;
