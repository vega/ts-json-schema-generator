export enum AEnum {
    a = "a",
    A = "A",
}

type A = { kind: AEnum; a: string };
type B = { kind: "b" | "B"; b: string };

/**
 * @discriminator kind
 */
export type AB = A | B;
