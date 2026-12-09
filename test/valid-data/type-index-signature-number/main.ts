export interface Column {
    name: string;
}

export interface Columns {
    [index: number]: Column;
}

export interface NamedColumns extends Columns {
    name: string;
}

function createColumns() {
    const columns: { [index: number]: Column } = {};
    return columns;
}

export class MyObject {
    declared?: NamedColumns;
    inferred = createColumns();
}
