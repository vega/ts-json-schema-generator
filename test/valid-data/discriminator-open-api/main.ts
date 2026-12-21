type A1 = {
    id_type: "a1";
    id: string;
};

type A2 = {
    id_type: "a2";
    id: string;
};

type C = {
    name: string;
    address: string;
};

type A = { kind: "a"; a: string };
type B = { kind: "b"; b: string };

export interface MyObject {
    /**
     * @discriminator id_type
     */
    intersection?: (A1 & C) | (A2 & C);
    /**
     * @discriminator kind
     * @nullable
     */
    nullable?: A | B;
}
