export enum Kind {
    Named = "named",
}

export type A = { type: "A"; a: string };
export type B = { type: "B"; b: string };
export type C = { type: "C"; c: string };

/**
 * @discriminator typo
 */
export type Misspelled = A | B;

/**
 * @discriminator
 */
export type Unnamed = A | B;

export type SameValue = { type: "A"; same: string };
export type Text = { type: string; text: string };
export type Missing = { missing: string };
export type Optional = { type?: "optional"; optional: string };
export type Named = { type: Kind; named: string };
export type Numeric = { type: 1; numeric: string };
export type Union = B | C;

/**
 * @discriminator type
 */
export type OpenApi = A | SameValue | Text | Missing | Optional | Named | Numeric | Union | null;
