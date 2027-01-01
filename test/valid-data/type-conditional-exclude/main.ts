export type Primitives = string | number | boolean;

type Keys = "id" | "_id" | "name" | "v1.name" | "v1x";

type Prefixed = `a_${string}` | `b_${string}`;

export type MyObject = {
    primitives: Primitives;
    noNumber: Exclude<Primitives, number>;
    noNumberAndBoolean: Exclude<Primitives, number | boolean>;
    noStringAndNumber: Exclude<Exclude<Primitives, number>, string>;
    noUnderscore: Exclude<Keys, `_${string}`>;
    noVersion: Exclude<Keys, `v1.${string}`>;
    onlyNamed: Extract<Keys, `${string}name`>;
    prefixed: Prefixed;
};
