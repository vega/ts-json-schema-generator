export type EmptyRecord = Record<string, never>;

export interface Components {
    schemas: {
        "recordTest.89e6481d": {
            a: Components["schemas"]["Record<string,string>.992e92f3"];
            b: Components["schemas"]["Record<any,any>.992e92f3"];
            c: Components["schemas"]["Record<string,never>.992e92f3"];
            /** Format: date-time */
            d: string;
        };
        "Record<string,string>.992e92f3": EmptyRecord;
        "Record<any,any>.992e92f3": Record<string, never>;
        "Record<string,never>.992e92f3": EmptyRecord;
        /** Format: date-time */
        "Date.8c67fa4a": string;
        "Union.A": { kind: "a" };
        "Union.B": { kind: "b" };
        WithOptional: {
            /** Optional note */
            opt?: string;
        };
    };
}

export interface NeverSiblingComponents {
    schemas: {
        Item: {
            /** Item id */
            id: number;
        };
    };
    responses: never;
}

interface Base {
    baseProp: number;
}

interface Child extends Base {
    inherited: Child["baseProp"];
}

interface Inner<T> {
    value: T;
}

interface Outer<T> {
    innerValue: Inner<number>["value"];
    outerValue: T;
}

export interface MyObject {
    record: Components["schemas"]["recordTest.89e6481d"];
    date: Components["schemas"]["Date.8c67fa4a"];
    unionMember: Components["schemas"]["Union.A" | "Union.B"];
    optionalProp: Components["schemas"]["WithOptional"]["opt"];
    neverSiblingItem: NeverSiblingComponents["schemas"]["Item"];
    inherited: Child["inherited"];
    genericShadow: Outer<string>;
}
