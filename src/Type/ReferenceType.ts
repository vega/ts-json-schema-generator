import { JsonTypeError } from "../Error/Errors.js";
import { BaseType } from "./BaseType.js";
import type { LiteralType } from "./LiteralType.js";

interface PropertyKeys {
    keys: LiteralType[];
    indexType?: () => BaseType | boolean;
}

export class ReferenceType extends BaseType {
    private type: BaseType | null = null;

    private id: string | null = null;

    private name: string | null = null;

    private propertyResolver: ((key: LiteralType) => BaseType | undefined) | null = null;

    private keyResolver?: () => PropertyKeys;

    public getId(): string {
        if (this.id === null || this.id === undefined) {
            throw new JsonTypeError("Reference type ID not set yet", this);
        }

        return this.id;
    }

    public setId(id: string): void {
        this.id = id;
    }

    public getName(): string {
        if (this.name === null || this.name === undefined) {
            throw new JsonTypeError("Reference type name not set yet", this);
        }

        return this.name;
    }

    public setName(name: string): void {
        this.name = name;
    }

    public getType(): BaseType {
        if (this.type === null || this.type === undefined) {
            throw new JsonTypeError("Reference type not set yet", this);
        }

        return this.type;
    }

    public hasType(): boolean {
        return this.type !== null && this.type !== undefined;
    }

    public setType(type: BaseType): void {
        if (this.keyResolver) {
            this.keyResolver = undefined;
            this.propertyResolver = null;
        }
        this.type = type;
        this.setId(type.getId());
        this.setName(type.getName());
    }

    /**
     * The properties of a type are only known once it is created. The resolver lets `T["key"]` be resolved earlier,
     * like `Pick<User, "id">` in a member of `User`.
     */
    public setPropertyResolver(resolver: (key: LiteralType) => BaseType | undefined): void {
        this.propertyResolver = resolver;
    }

    /** `keyof` can read the member names before their types have been created. */
    public setKeyResolver(resolver: () => PropertyKeys): void {
        let keys: PropertyKeys | undefined;
        this.keyResolver = () => (keys ??= resolver());
    }

    public getPropertyKeys(): PropertyKeys | undefined {
        return this.keyResolver?.();
    }

    public getPropertyType(key: LiteralType): BaseType | undefined {
        return this.propertyResolver?.(key);
    }
}
