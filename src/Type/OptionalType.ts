import { BaseType } from "./BaseType.js";

export class OptionalType extends BaseType {
    public constructor(private item: BaseType) {
        super();
    }

    public getId(): string {
        return `${this.item.getId()}?`;
    }

    public getName(): string {
        return `${this.item.getName()}?`;
    }

    public getType(): BaseType {
        return this.item;
    }
}
