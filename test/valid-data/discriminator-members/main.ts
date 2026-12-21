type A = { kind: "a"; a: string };
type B = { kind: "b"; b: string };

/**
 * A description does not change what the member accepts
 */
type C = { kind: "c"; c: string };

type RedCat = { color: "red" };
type AshCat = { color: "ash" };

/**
 * @discriminator color
 */
type Cat = AshCat | RedCat;

interface FunctionDeclaration {
    kind: "function";
    name: string;
}

interface ClassDeclaration {
    kind: "class";
    name: string;
}

interface CustomElementDeclaration {
    kind: "class";
    name: string;
    customElement: true;
}

/**
 * @nullable
 */
type NullableC = C;

/**
 * @nullable
 */
type NullableUnion = A | B;

/**
 * @hidden
 */
export type Hidden = { kind: "hidden" };

export type AlsoHidden = Hidden;
type AOrB = A | B;
type BOrNull = B | null;
type COrText = C | { kind: string; text: string };

export interface MyObject {
    /**
     * @discriminator animal
     */
    nested?: ({ animal: "cat" } & Cat) | { animal: "dog" };
    /**
     * @discriminator kind
     */
    shared?: FunctionDeclaration | ClassDeclaration | CustomElementDeclaration;
    /**
     * @discriminator kind
     */
    withNull?: A | B | null;
    /**
     * @discriminator kind
     */
    single?: A | null;
    /**
     * @discriminator kind
     */
    nullableMember?: A | B | NullableC;
    /**
     * @discriminator kind
     */
    nullableAlias?: NullableUnion;
    /**
     * @discriminator kind
     */
    unions?: AOrB | C | AlsoHidden;
    /**
     * @discriminator kind
     */
    otherUnions?: A | BOrNull | COrText;
    /**
     * @discriminator kind
     */
    open?: A | B | Record<string, number>;
}
