import { JsonTypeError } from "../Error/Errors.js";
import { BaseType } from "./BaseType.js";
import type { LiteralType } from "./LiteralType.js";

export class ReferenceType extends BaseType {
    private type: BaseType | null = null;

    private id: string | null = null;

    private name: string | null = null;

    private propertyResolver: ((key: LiteralType) => BaseType | undefined) | null = null;

    private keyResolver: (() => readonly LiteralType[]) | null = null;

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

    public getPropertyType(key: LiteralType): BaseType | undefined {
        return this.propertyResolver?.(key);
    }

    /**
     * `keyof` and mapped types such as `Omit` need every key while the declaration is still being created.
     * The resolver lists those keys without finishing the type.
     */
    public setKeyResolver(resolver: () => readonly LiteralType[]): void {
        this.keyResolver = resolver;
    }

    public getKeys(): readonly LiteralType[] | undefined {
        return this.keyResolver?.();
    }
}
