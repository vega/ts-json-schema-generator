import { AliasType } from "./AliasType.js";
import { BaseType } from "./BaseType.js";
import { hash } from "../Utils/nodeKey.js";

// oxlint-disable-next-line quality/no-unsafe-dictionary-type -- A custom reader decides what its annotations hold.
export type Annotations = Record<string, unknown>;

export class AnnotatedType extends BaseType {
    public constructor(
        private type: BaseType,
        private annotations: Annotations,
        private nullable: boolean,
    ) {
        super();
    }

    public getId(): string {
        return this.type.getId() + hash([this.isNullable(), this.annotations]);
    }

    public getName(): string {
        // An alias already names its annotations. Other annotations can distinguish
        // types with the same underlying name, such as Date and string.
        return this.type instanceof AliasType
            ? this.type.getName()
            : this.type.getName() + hash([this.isNullable(), this.annotations]);
    }

    public getType(): BaseType {
        return this.type;
    }
    public getAnnotations(): Annotations {
        return this.annotations;
    }
    public isNullable(): boolean {
        return this.nullable;
    }
}
