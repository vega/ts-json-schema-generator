interface Base {
    id: string;
}

export interface MyType extends Base {
    /** @minLength 1 */
    name: string;
    tags?: string[];
    manager?: Pick<MyType, "id" | "name" | "tags">;
}
