import { derefType } from "../Utils/derefType.js";
import { BaseType } from "./BaseType.js";
import { RestType } from "./RestType.js";

function normalize(types: readonly BaseType[]): BaseType[] {
    const normalized: BaseType[] = [];

    for (const type of types) {
        if (type instanceof RestType) {
            const inner_type = derefType(type.getType());
            if (inner_type instanceof TupleType) {
                normalized.push(...normalize(inner_type.getTypes()));
            } else {
                normalized.push(type);
            }
        } else {
            normalized.push(type);
        }
    }
    return normalized;
}

export class TupleType extends BaseType {
    private types: readonly BaseType[];
    private id: string | undefined;

    public constructor(types: readonly BaseType[]) {
        super();

        this.types = normalize(types);
    }

    public getId(): string {
        return (this.id ??= `[${this.types.map((item) => item?.getId() ?? "never").join(",")}]`);
    }

    public getTypes(): readonly BaseType[] {
        return this.types;
    }

    public setTypes(types: readonly BaseType[]): void {
        this.types = types;
        this.id = undefined;
    }
}
