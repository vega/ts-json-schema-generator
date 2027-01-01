import { BaseType } from "./BaseType.js";
import { strip } from "../Utils/String.js";

export class ObjectProperty {
    public constructor(
        private name: string,
        private type: BaseType,
        private required: boolean,
    ) {}

    public getName(): string {
        return strip(this.name);
    }
    public getType(): BaseType {
        return this.type;
    }
    public isRequired(): boolean {
        return this.required;
    }
}

export class ObjectType extends BaseType {
    public constructor(
        private id: string,
        private baseTypes: readonly BaseType[],
        private properties: readonly ObjectProperty[],
        private additionalProperties: BaseType | boolean,
        // whether the object is `object`
        private nonPrimitive: boolean = false,
        // whether `additionalProperties` is the value type of a `number` index signature
        private numericIndex: boolean = false,
        // Methods stay out of the schema. Assignability still needs them, or an interface whose only
        // member is a method looks empty and every object matches it.
        private methods: readonly ObjectProperty[] | (() => readonly ObjectProperty[]) = [],
    ) {
        super();
    }

    private resolvedMethods: readonly ObjectProperty[] | undefined;

    public getId(): string {
        return this.id;
    }

    public getBaseTypes(): readonly BaseType[] {
        return this.baseTypes;
    }
    public getProperties(): readonly ObjectProperty[] {
        return this.properties;
    }
    public getAdditionalProperties(): BaseType | boolean {
        return this.additionalProperties;
    }
    public getNonPrimitive(): boolean {
        return this.nonPrimitive;
    }
    public hasNumericIndex(): boolean {
        return this.numericIndex;
    }
    public replaceMembers(
        baseTypes: readonly BaseType[],
        properties: readonly ObjectProperty[],
        additionalProperties: BaseType | boolean,
        methods: readonly ObjectProperty[],
    ): void {
        this.baseTypes = baseTypes;
        this.properties = properties;
        this.additionalProperties = additionalProperties;
        this.methods = methods;
        this.resolvedMethods = [...methods];
    }

    public getMethods(): readonly ObjectProperty[] {
        if (!this.resolvedMethods) {
            this.resolvedMethods = typeof this.methods === "function" ? this.methods() : this.methods;
        }
        return this.resolvedMethods;
    }
}
