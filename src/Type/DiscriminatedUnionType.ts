import { BaseType } from "./BaseType.js";
import type { UnionType } from "./UnionType.js";

/**
 * A union together with the property that its `@discriminator` tag names.
 */
export class DiscriminatedUnionType extends BaseType {
    private id: string | undefined;

    public constructor(
        private union: UnionType,
        private discriminator: string,
    ) {
        super();
    }

    public getId(): string {
        return (this.id ??= `discriminator-${this.discriminator}-${this.union.getId()}`);
    }

    public getName(): string {
        return this.union.getName();
    }

    public getUnion(): UnionType {
        return this.union;
    }

    public getDiscriminator(): string {
        return this.discriminator;
    }
}
