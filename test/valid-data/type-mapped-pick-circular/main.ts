interface Base {
    id: string;
}

export interface MyType extends Base {
    manager?: Pick<MyType, "id" | "name" | "tags">;
    /** @minLength 1 */
    name: string;
    tags?: string[];
    alias: Alias;
    model: Model;
}

type Alias = {
    self?: Pick<Alias, "value">;
    value: number;
};

class Model {
    constructor(public param: boolean) {}
    self?: Pick<Model, "param">;
}
