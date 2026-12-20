import { BaseType } from "./BaseType.js";

export class RestType extends BaseType {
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
        return `...${this.item.getId()}${this.title || ""}`;
    }

    public getName(): string {
        return `...${this.item.getName()}${this.title || ""}`;
    }

    public getTitle(): string | null {
        return this.title;
    }

    public getType(): BaseType {
        return this.item;
    }
}
