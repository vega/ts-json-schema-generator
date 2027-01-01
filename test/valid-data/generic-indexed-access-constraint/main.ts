export interface MyGeneric<T extends { a?: string; b: number }> {
    a?: T["a"];
    b: T["b"];
}

interface Options {
    name: string;
    select?: unknown;
}

export type Selection<T extends Options> = T["select"];
/** An alias with documentation. */
type Documented = unknown;
type Local = unknown;

interface Series<T extends Options> {
    select?: T["select"] & { color?: string } & { disabled?: boolean };
}

export interface Dictionary {
    name: string;
    [key: string]: string;
}

interface Narrow<T extends { name: string; select?: { scale?: boolean } }> {
    select?: T["select"] & { color?: string };
}

type Missing = { name: string };

export interface MyObject extends MyGeneric<{ b: number }>, Series<Missing> {
    intersection?: Series<Missing & { extra?: boolean }>;
    union?: Series<Missing | { name: string; id: number }>;
    mixed?: Series<Missing | Dictionary>;
    narrow?: Narrow<Missing>;
    indexed?: Selection<Dictionary>;
    aliased?: Selection<Missing> & { color?: string };
    documented?: Documented & { color?: string };
    neutral?: Documented & Local;
}
