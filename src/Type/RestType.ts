import { BaseType } from "./BaseType.js";

export class RestType extends BaseType {
    private id: string | undefined;

    /**
     * @param item An array, a tuple or an inferred type, or a type that resolves to one of them, like an alias.
     */
    public constructor(
        private item: BaseType,
        private title: string | null = null,
    ) {
        super();
    }

    public getId(): string {
        return (this.id ??= `...${this.item.getId()}${this.title || ""}`);
    }

    public getTitle(): string | null {
        return this.title;
    }

    public getType(): BaseType {
        return this.item;
    }

    public setType(type: BaseType): void {
        this.item = type;
        this.id = undefined;
    }
}
