// tests #1492 bug: a kind that no member has was accepted
// tests #1836 bug: 'Type "Animal" has multiple definitions' for a member that refers to the union
export type Fish = {
    animal_type: "fish";
    found_in: "ocean" | "river";
};

export type Bird = {
    animal_type: "bird";
    can_fly: boolean;
    likes_to_eat: Animal;
};

/**
 * @discriminator animal_type
 */
export type Animal = Bird | Fish;

// tests #1682 bug: kinds that are unions of literals left the list of allowed kinds empty
type LowerOrUpperA = { kind: "a" | "A"; a: string };
type LowerOrUpperB = { kind: "b" | "B"; b: string };

/**
 * @discriminator kind
 */
export type LiteralUnionKinds = LowerOrUpperA | LowerOrUpperB;

// tests #1718 bug: the values of a kind with a named type were missing in the list of allowed kinds
export enum AEnum {
    a = "a",
    A = "A",
}

type EnumKind = { kind: AEnum; a: string };

/**
 * @discriminator kind
 */
export type NamedKinds = EnumKind | LowerOrUpperB;

// tests #1750 bug: "Duplicate discriminator values: cat" for an intersection with another tagged union
type RedCat = { color: "red" };
type AshCat = { color: "ash" };

/**
 * @discriminator color
 */
type Cat = AshCat | RedCat;

/**
 * @discriminator animal
 */
export type Pet = ({ animal: "cat" } & Cat) | { animal: "dog" };

// tests #2323 bug: "Duplicate discriminator values: class" for members that another property tells apart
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
 * @discriminator kind
 */
export type SharedKind = FunctionDeclaration | ClassDeclaration | CustomElementDeclaration;

// tests #2424 bug: 'Cannot find discriminator keyword "kind"' for members without the property
interface SimpleDeclaration {
    name: string;
}

interface AnotherDeclaration {
    name: string;
    value: number;
}

/**
 * @discriminator kind
 */
export type MissingKind = FunctionDeclaration | ClassDeclaration | SimpleDeclaration | AnotherDeclaration;

// tests #2631 bug: an optional kind that is not a literal accepted a value of any type
interface WithAttribute {
    kind: "field";
    name: string;
    attribute?: string;
}

interface WithoutAttribute {
    kind: "field";
    name: string;
}

/**
 * @discriminator attribute
 */
export type OptionalKind = WithAttribute | WithoutAttribute;

// tests #2609 bug: only the presence of the property tells the members apart
interface Typed {
    type: string;
}

interface Empty {}

/**
 * @discriminator type
 */
export type PresenceOnly = Typed | Empty;

// Kinds that are not literals next to a literal kind: every valid value was rejected
type KindA = { kind: "a"; a: string };
type KindB = { kind: "b"; b: string };
type StringKind = { kind: string; s: string };
type TemplateKind = { kind: `x-${string}`; t: string };

/**
 * @discriminator kind
 */
export type NonLiteralKinds = KindB | StringKind | TemplateKind;

// A kind with an annotation that changes its schema, and that is optional through `undefined`
type PatternKind = {
    /**
     * @pattern ^p
     */
    kind: string | undefined;
    p: string;
};

/**
 * @discriminator kind
 */
export type AnnotatedKind = KindA | PatternKind;

// A member that is not an object
/**
 * @discriminator kind
 */
export type WithNull = KindA | KindB | null;

// A single object member has nothing to be told apart from
/**
 * @discriminator kind
 */
export type SingleMember = KindA | null;

// The annotations of the tagged alias stay
/**
 * @nullable
 */
type NullablePlain = KindA | KindB;

/**
 * @discriminator kind
 */
export type TaggedNullableAlias = NullablePlain;

// Members with annotations: a tagged union, and an object that also accepts `null`
/**
 * @nullable
 */
type AnnotatedKindC = { kind: "c"; c: string };

/**
 * @discriminator kind
 */
export type AnnotatedMembers = TaggedAlias | AnnotatedKindC | { kind: "d"; d: string };

// tests #2046: the open member accepts every object, so the tag cannot make the union stricter
type OpenObject = { [key: string]: unknown };

/**
 * @discriminator kind
 */
export type WithOpenObject = KindA | KindB | OpenObject;

// Kinds that are not strings, and an optional literal kind
type One = { kind: 1; one: string };
type TrueOrNull = { kind: true | null; flag: string };
type MaybeTwo = { kind?: 2; two: string };

/**
 * @discriminator kind
 */
export type OtherLiterals = One | TrueOrNull | MaybeTwo;

// Kinds of a base interface, with and without an override
interface Shape {
    kind: string;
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

interface OtherShape extends Shape {
    other: boolean;
}

/**
 * @discriminator kind
 */
export type Inherited = Circle | Square | OtherShape;

// The tag only applies where it is written: `Plain` stays a plain union
export type Plain = KindA | KindB;

/**
 * @discriminator kind
 */
export type TaggedAlias = Plain;

export interface TaggedProperty {
    /**
     * @discriminator kind
     */
    tagged: KindA | KindB;
    plain: Plain;
}

// Types that are made from a tagged union are plain unions
export type PartialOfTagged = Partial<TaggedAlias>;
export type TaggedAndMore = TaggedAlias & { more: string };

// tests #2010: the OpenAPI discriminator of members that are intersections
type A1 = { id_type: "a1"; id: string };
type A2 = { id_type: "a2"; id: string };
type C = { name: string; address: string };

/**
 * @discriminator id_type
 */
export type Intersections = (A1 & C) | (A2 & C);
