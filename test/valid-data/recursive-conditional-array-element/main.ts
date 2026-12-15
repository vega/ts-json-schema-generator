type ArrayElement<T> = T extends readonly (infer E)[] ? E : T;

type Options<T> = {
    title?: string;
    description?: string;
    disabled?: boolean;
    readonly?: boolean;
    widget?: string;
    field?: string;
    value?: T;
    values?: T[];
    other?: Record<string, T>;
};

type MakeUI<T> = {
    [P in keyof T as `ui:${string & P}`]: T[P];
};

type UiSchema<T = any> = MakeUI<Options<T>> & {
    items?: UiSchema<ArrayElement<T>>;
};

export type Model = UiSchema;
