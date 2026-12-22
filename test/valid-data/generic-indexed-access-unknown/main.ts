interface Options {
    name: string;
    select?: unknown;
}

interface SeriesBase<T extends Options> {
    select?: T["select"] & { color?: string } & { disabled?: boolean };
    aliased?: Selection<T> & { color?: string } & { disabled?: boolean };
}

interface Dictionary {
    name: string;
    [key: string]: string;
}

type Selection<T extends Options> = T["select"];

export interface Series extends SeriesBase<{ name: string }> {
    intersection?: SeriesBase<{ name: string } & { extra?: boolean }>;
    indexed?: Selection<Dictionary>;
}
