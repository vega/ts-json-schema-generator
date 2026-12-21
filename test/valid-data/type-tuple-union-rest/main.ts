export interface MyObject {
    arrays: [number, ...(string[] | boolean[])];
    arrayOrTuple: [number, ...(string[] | [boolean, boolean])];
    optional: [number, string?, ...(string[] | boolean[])];
}
