type A = { kind: "a"; a: string };
type B = { kind: "b"; b: string };

/**
 * @nullable
 */
type NullableC = { kind: "c"; c: string };

/**
 * @nullable
 */
type NullableUnion = A | B;

export interface MyObject {
    /**
     * @discriminator kind
     */
    withNull?: A | B | null;
    /**
     * @discriminator kind
     */
    singleMember?: A | null;
    /**
     * @discriminator kind
     */
    nullableMember?: A | B | NullableC;
    /**
     * @discriminator kind
     */
    nullableAlias?: NullableUnion;
}
