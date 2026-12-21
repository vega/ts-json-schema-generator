export enum AEnum {
    a = "a",
    A = "A",
}

type BKind = "b" | "B";
export type Text = string;

type EnumKind = { kind: AEnum; a: string };
type AliasKind = { kind: BKind; b: string };

type One = { kind: 1; one: string };
type Bool = { kind: boolean; bool: string };
type Null = { kind: null; null: string };
type MaybeTwo = { kind?: 2; two: string };
type Undefined = { kind: undefined; undefined: string };

interface Shape {
    kind: "circle" | "square" | "triangle";
    name: string;
}

interface Circle extends Shape {
    kind: "circle";
    radius: number;
}

interface Square extends Shape {
    kind: "square";
    side: number;
}

// Has the property of `Shape`, with every value
interface Named extends Shape {
    named: true;
}

type A = {
    /**
     * A description does not change the values
     */
    kind: "a";
    a: string;
};

type B = { kind: "b"; b: string };
type HasText = { kind: Text };
type Other = HasText & { other: string };

type Pattern = {
    /**
     * @pattern ^p
     */
    kind: string | undefined;
    pattern: string;
};

type Replaced = {
    /**
     * @const "replaced"
     */
    kind: "r";
    replaced: string;
};

type AsNumber = {
    /**
     * @asType number
     */
    kind: AEnum;
    asNumber: string;
};

interface WithAttr {
    kind: "field";
    name: string;
    attribute?: string;
}

interface WithoutAttr {
    kind: "field";
    name: string;
}

export interface MyObject {
    /**
     * @discriminator kind
     */
    named?: EnumKind | AliasKind;
    /**
     * @discriminator kind
     */
    literals?: One | Bool | Null | MaybeTwo | Undefined;
    /**
     * @discriminator kind
     */
    inherited?: Circle | Square | Named;
    /**
     * @discriminator kind
     */
    nonLiteral?: A | B | Other | Pattern;
    /**
     * @discriminator kind
     */
    replaced?: A | B | Replaced | AsNumber;
    /**
     * @discriminator attribute
     */
    optional?: WithAttr | WithoutAttr;
}
