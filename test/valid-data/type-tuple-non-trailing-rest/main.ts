export type MiddleRest = [string, ...number[], boolean];
export type LeadingRest = [...string[], number];

export interface MyObject {
    middle: MiddleRest;
    leading: LeadingRest;
}
