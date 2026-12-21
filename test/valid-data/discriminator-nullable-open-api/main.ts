type A = { kind: "a"; a: string };
type B = { kind: "b"; b: string };

/**
 * @discriminator kind
 * @nullable
 */
export type MyType = A | B;
