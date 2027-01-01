import type { JSONSchema7Definition } from "json-schema";
import type { Definition } from "../Schema/Definition.js";
import type { SubTypeFormatter } from "../SubTypeFormatter.js";
import type { BaseType } from "../Type/BaseType.js";
import { NeverType } from "../Type/NeverType.js";
import { UnionType } from "../Type/UnionType.js";
import type { TypeFormatter } from "../TypeFormatter.js";
import { derefType } from "../Utils/derefType.js";
import { uniqueArray } from "../Utils/uniqueArray.js";

export class UnionTypeFormatter implements SubTypeFormatter {
    public constructor(protected childTypeFormatter: TypeFormatter) {}

    public supportsType(type: BaseType): boolean {
        return type instanceof UnionType;
    }
    public getDefinition(type: UnionType): Definition {
        const definitions = type
            .getTypes()
            .filter((item) => !(derefType(item) instanceof NeverType))
            .map((item) => this.childTypeFormatter.getDefinition(item));

        const flattenedDefinitions: JSONSchema7Definition[] = [];

        // Flatten anyOf inside anyOf unless the anyOf has an annotation
        for (const def of definitions) {
            if (typeof def === "object" && def.anyOf && Object.keys(def).length === 1) {
                flattenedDefinitions.push(...def.anyOf);
            } else {
                flattenedDefinitions.push(def);
            }
        }

        const [first] = flattenedDefinitions;

        // A boolean schema of a custom formatter is not a definition, so it stays inside `anyOf`.
        return flattenedDefinitions.length > 1 || typeof first === "boolean" ? { anyOf: flattenedDefinitions } : first;
    }
    public getChildren(type: UnionType): BaseType[] {
        return uniqueArray(type.getTypes().flatMap((item) => this.childTypeFormatter.getChildren(item)));
    }
}
