import { BaseType } from "./BaseType.js";

export type LiteralValue = string | number | boolean;

export class LiteralType extends BaseType {
    private id: string | undefined;

    public constructor(private value: LiteralValue) {
        super();
    }

    public getId(): string {
        return (this.id ??= JSON.stringify(this.value));
    }

    public hasStructuralId(): boolean {
        return true;
    }

    public getValue(): LiteralValue {
        return this.value;
    }

    public isString(): boolean {
        return typeof this.value === "string";
    }
}
