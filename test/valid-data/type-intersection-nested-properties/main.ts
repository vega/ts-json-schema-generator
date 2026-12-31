export type NestedIntersection = {
    a: {
        b: any;
    };
} & {
    a: {
        c: any;
    };
};

export type NestedConflictingLiterals = {
    a: {
        b: "x";
    };
} & {
    a: {
        b: "y";
    };
};

export type NestedHasOwnProperty = {
    a: {
        hasOwnProperty: string;
    };
} & {
    a: {
        c: number;
    };
};

export type NestedConstrainedIndex = {
    a: {
        [k: string]: "x" | "y";
    };
} & {
    a: {
        fixed: "x";
    };
};

export type NestedArrayIndex = {
    a: {
        [k: string]: string[] | number;
    };
} & {
    a: {
        fixed: number;
    };
};
