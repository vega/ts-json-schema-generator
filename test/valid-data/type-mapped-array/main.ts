type Test = string[];

type WithNumbers<T> = {
    [P in keyof T]: T[P] | number;
};

export interface MyObject {
    withNumbers: WithNumbers<Test>;
    withNumbersInline: { [P in keyof Test]: Test[P] | number };
    readonlyArray: Readonly<Test>;
    partialTuple: Partial<[string, number]>;
    requiredTuple: Required<[string?, number?]>;
    readonlyTuple: Readonly<[string, number?]>;
    partialRestTuple: Partial<[string, ...number[]]>;
}
