import type { RawTypeName } from "../Schema/RawType.js";
import type { EnumValue } from "../Type/EnumType.js";

export function typeName(value: EnumValue): RawTypeName {
    if (value === null) {
        return "null";
    }

    if (typeof value === "string") {
        return "string";
    }

    if (typeof value === "number") {
        return "number";
    }

    return "boolean";
}
