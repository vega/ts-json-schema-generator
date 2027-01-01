import { BaseType } from "./BaseType.js";

export class ArrayType extends BaseType {
    private id: string | undefined;

    public constructor(private item: BaseType) {
        super();
    }

    public getId(): string {
        return (this.id ??= `${this.item.getId()}[]`);
    }

    public getItem(): BaseType {
        return this.item;
    }

    public setItem(item: BaseType): void {
        this.item = item;
        this.id = undefined;
    }
}
