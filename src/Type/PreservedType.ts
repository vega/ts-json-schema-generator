import { BaseType } from "./BaseType.js";

/**
 * A `Date` or `Promise` kept in its declared form while a conditional compares it. The schema form is the
 * unwrapped type that the generator emits everywhere else.
 */
export class PreservedType extends BaseType {
    public constructor(
        private type: BaseType,
        private schema: BaseType,
    ) {
        super();
    }

    public getId(): string {
        return `preserved-${this.type.getId()}`;
    }

    public getType(): BaseType {
        return this.type;
    }

    public getSchema(): BaseType {
        return this.schema;
    }
}
