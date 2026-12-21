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

/**
 * @discriminator id_type
 */
export type A = (A1 & C) | (A2 & C);
