import { BaseType } from "./BaseType.js";

export class IntersectionType extends BaseType {
    private id: string | undefined;

    public constructor(private types: BaseType[]) {
        super();
    }

    public getId(): string {
        return (this.id ??= `(${this.types.map((type) => type.getId()).join("&")})`);
    }

    public getTypes(): BaseType[] {
        return this.types;
    }

    public setTypes(types: BaseType[]): void {
        this.types = types;
        this.id = undefined;
    }
}
