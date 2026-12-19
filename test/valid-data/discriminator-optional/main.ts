export interface WithAttr {
    kind: "field";
    name: string;
    attribute?: string;
}

export interface WithoutAttr {
    kind: "field";
    name: string;
}

/**
 * @discriminator attribute
 */
export type Member = WithAttr | WithoutAttr;
