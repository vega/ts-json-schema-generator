type A = { kind: "a"; a: string };
type B = { kind: "b"; b: string };
type Other = { kind: string; other: string };

type Pattern = {
    /**
     * @pattern ^p
     */
    kind: string | undefined;
    pattern: string;
};

/**
 * @discriminator kind
 */
export type MyType = A | B | Other | Pattern;
