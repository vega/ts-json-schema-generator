import { BaseType } from "./BaseType.js";

export class AliasType extends BaseType {
    public constructor(
        private id: string,
        private type: BaseType,
    ) {
        super();
    }

    public getId(): string {
        return this.id;
    }

    public getType(): BaseType {
        return this.type;
    }

    public setType(type: BaseType): void {
        this.type = type;
    }
}
