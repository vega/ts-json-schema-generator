type Intersected = {
    /** Array of vertex indices. */
    v: number[];
} & {};

export type MyObject = Required<Intersected>;
