export type BaseExample<T> = {
    results: T;
};

export type BaseExampleWithDefault<T = Record<string, unknown>[]> = {
    results: T;
};

export type BaseExampleWithConstraint<T extends Record<string, unknown>[]> = {
    results: T;
};
