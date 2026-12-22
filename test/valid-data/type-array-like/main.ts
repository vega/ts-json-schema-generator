export interface NamedList extends ArrayLike<number> {
    name: string;
}

export interface DataOption {
    data?: ArrayLike<number>;
    named?: NamedList;
}
