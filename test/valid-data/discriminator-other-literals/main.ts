type One = { kind: 1; one: string };
type TrueOrNull = { kind: true | null; flag: string };
type MaybeTwo = { kind?: 2; two: string };

/**
 * @discriminator kind
 */
export type MyType = One | TrueOrNull | MaybeTwo;
