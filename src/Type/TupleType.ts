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

    public constructor(types: readonly BaseType[]) {
        super();

        this.types = normalize(types);
    }

    public getId(): string {
        return `[${this.types.map((item) => item?.getId() ?? "never").join(",")}]`;
    }

    public getName(): string {
        return `[${this.types.map((item) => item?.getName() ?? "never").join(",")}]`;
    }

    public getTypes(): readonly BaseType[] {
        return this.types;
    }
}
