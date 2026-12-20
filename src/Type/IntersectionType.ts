import { BaseType } from "./BaseType.js";

export class IntersectionType extends BaseType {
    public constructor(private types: BaseType[]) {
        super();
    }

    public getId(): string {
        return `(${this.types.map((type) => type.getId()).join("&")})`;
    }

    public getName(): string {
        return `(${this.types.map((type) => type.getName()).join("&")})`;
    }

    public getTypes(): BaseType[] {
        return this.types;
    }
}
