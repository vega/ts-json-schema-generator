export interface NamedList extends ArrayLike<number> {
    name: string;
}

export interface PlainList extends ArrayLike<number> {}

export interface DataOption {
    data?: ArrayLike<number>;
    named?: NamedList;
    plain?: PlainList;
}
