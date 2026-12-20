import { BaseType } from "./BaseType.js";

export class AliasType extends BaseType {
    public constructor(
        private id: string,
        private type: BaseType,
        private name: string = id,
    ) {
        super();
    }

    public getId(): string {
        return this.id;
    }

    public getName(): string {
        return this.name;
    }

    public getType(): BaseType {
        return this.type;
    }
}
