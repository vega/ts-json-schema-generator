import type { Definition } from "./Schema/Definition.js";
import type { SubTypeFormatter } from "./SubTypeFormatter.js";
import type { BaseType } from "./Type/BaseType.js";
import { uniqueArray } from "./Utils/uniqueArray.js";

export class CircularReferenceTypeFormatter implements SubTypeFormatter {
    protected definition: Map<BaseType, Definition> = new Map();
    protected children: Map<BaseType, BaseType[]> = new Map();

    public constructor(protected childTypeFormatter: SubTypeFormatter) {}

    public supportsType(type: BaseType): boolean {
        return this.childTypeFormatter.supportsType(type);
    }
    public getDefinition(type: BaseType): Definition {
        const cached = this.definition.get(type);
        if (cached !== undefined) {
            return cached;
        }

        const definition: Definition = {};
        this.definition.set(type, definition);
        const formatted = this.childTypeFormatter.getDefinition(type);
        if (typeof formatted !== "object") {
            // A boolean schema has no keywords to copy onto the placeholder object.
            this.definition.set(type, formatted);
            return formatted;
        }
        Object.assign(definition, formatted);
        return definition;
    }
    public getChildren(type: BaseType): BaseType[] {
        const cached = this.children.get(type);
        if (cached !== undefined) {
            return cached;
        }

        // A circular reference to the type while its children are collected gets no children.
        this.children.set(type, []);
        const children = uniqueArray(this.childTypeFormatter.getChildren(type));
        this.children.set(type, children);
        return children;
    }
}
