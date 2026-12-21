import { BaseType } from "./BaseType.js";

export class OptionalType extends BaseType {
    private id: string | undefined;

    public constructor(private item: BaseType) {
        super();
    }

    public getId(): string {
        return (this.id ??= `${this.item.getId()}?`);
    }

    public getType(): BaseType {
        return this.item;
    }
}
