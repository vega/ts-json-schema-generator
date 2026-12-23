type Variant = 0 | "ONE";

type KVMap = {
    0: boolean;
    ONE: number;
};

export type Value = KVMap[Variant];

enum Kind {
    A = 0,
    B = "STR",
}

type EnumMap = {
    [Kind.A]: boolean;
    [Kind.B]: number;
};

export type EnumValue = EnumMap[Kind];

export interface Root {
    value: Value;
    numeric: KVMap[0];
    enumerated: EnumValue;
}
