export interface Column {
    name: string;
}

export type List<T> = { [index: number]: T };

export type ColumnList = List<Column>;

export interface NumericIndex {
    [index: number]: boolean;
}

type NumberAlias = number;

export interface NumericAliasIndex {
    [index: NumberAlias]: string;
}

export interface NumericBase {
    [index: number]: string;
}

export interface NumericChild extends NumericBase {
    name: string;
}

export interface StringChild extends NumericBase {
    name: string;
    [key: string]: string;
}

export interface NumericWithProperty {
    name: string;
    [index: number]: string;
}

export class NumericClass {
    public name!: string;
    [index: number]: string;
}

export type NumericIntersection = { [index: number]: string } & { name: string };

export type StringOrNumberKey = Record<string | number, boolean>;

function createList() {
    const list: { [index: number]: Column } = {};
    return list;
}

export class Inferred {
    list = createList();
}
