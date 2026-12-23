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
        // Methods stay off the schema, but `keyof` and indexed access still see their names.
        private methods: readonly ObjectProperty[] = [],
    ) {
        super();
    }

    public getId(): string {
        return this.id;
    }

    public getBaseTypes(): readonly BaseType[] {
        return this.baseTypes;
    }
    public getProperties(): readonly ObjectProperty[] {
        return this.properties;
    }
    public getMethods(): readonly ObjectProperty[] {
        return this.methods;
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
}
