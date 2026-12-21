export type List<T> = { head: T; tail: List<T> } | undefined;

export type Chain = { value: string; next: Chain } | undefined;

export interface Node {
    value: string;
}

export interface MyObject {
    list: List<Node>;
    chain: Chain;
}
