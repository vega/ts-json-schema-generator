type A = { kind: "a"; a: string };
type B = { kind: "b"; b: string };

export type Plain = A | B;

/**
 * @discriminator kind
 */
export type Tagged = Plain;

/**
 * Has the tag of `Tagged`
 */
type Described = Tagged;

export interface MyObject {
    // The tag of `Tagged` and of `tagged` does not change `Plain`
    plain: Plain;
    /**
     * @discriminator kind
     */
    tagged: Plain;
    // Already has the tag, so both stay a reference
    /**
     * @discriminator kind
     */
    taggedTwice: Tagged;
    /**
     * @discriminator kind
     */
    described: Described;
    // Types that are made from a tagged union are plain unions
    partial: Partial<Tagged>;
    intersection: Tagged & { more: string };
}
