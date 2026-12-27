import { BaseType } from "./BaseType.js";

export class DefinitionType extends BaseType {
    private id: string | undefined;

    public constructor(
        private name: string | undefined,
        private type: BaseType,
    ) {
        super();
    }

    public getId(): string {
        return (this.id ??= `def-${this.type.getId()}`);
    }

    public getName(): string {
        return this.name || super.getName();
    }

    public getType(): BaseType {
        return this.type;
    }

    public setType(type: BaseType): void {
        this.type = type;
        this.id = undefined;
    }
}
