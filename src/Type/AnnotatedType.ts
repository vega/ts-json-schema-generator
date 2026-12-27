import { BaseType } from "./BaseType.js";
import { hash } from "../Utils/nodeKey.js";

// oxlint-disable-next-line quality/no-unsafe-dictionary-type -- A custom reader decides what its annotations hold.
export type Annotations = Record<string, unknown>;

export class AnnotatedType extends BaseType {
    private id: string | undefined;

    public constructor(
        private type: BaseType,
        private annotations: Annotations,
        private nullable: boolean,
    ) {
        super();
    }

    public getId(): string {
        return (this.id ??= this.type.getId() + hash([this.isNullable(), this.annotations]));
    }

    public getType(): BaseType {
        return this.type;
    }

    public setType(type: BaseType): void {
        this.type = type;
        this.id = undefined;
    }
    public getAnnotations(): Annotations {
        return this.annotations;
    }
    public isNullable(): boolean {
        return this.nullable;
    }
}
