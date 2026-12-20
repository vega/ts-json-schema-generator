import type { JSONSchema7Definition } from "json-schema";
import type { Definition } from "../Schema/Definition.js";
import type { RawType } from "../Schema/RawType.js";
import { intersectionOfArrays } from "./intersectionOfArrays.js";

/**
 * Merges nested objects and arrays.
 *
 * @param a - lhs to merge.
 * @param b - rhs to merge.
 * @param intersectArrays - compute intersection of arrays (otherwise take the array from b).
 * @returns a and b merged together.
 */
export function deepMerge(
    a: { [key: string]: JSONSchema7Definition },
    b: { [key: string]: JSONSchema7Definition },
): { [x: string]: JSONSchema7Definition } {
    const output = { ...structuredClone(a), ...structuredClone(b) };

    for (const key in a) {
        if (Object.hasOwn(b, key)) {
            const elementA = a[key];
            const elementB = b[key];
            // The copy of elementB, since b is spread last.
            const merged = output[key];

            if (
                elementA !== null &&
                elementB !== null &&
                typeof elementA === "object" &&
                typeof elementB === "object" &&
                typeof merged === "object" &&
                "type" in elementA &&
                "type" in elementB
            ) {
                if (elementA.type === elementB.type) {
                    const enums = mergeConstsAndEnums(elementA, elementB);
                    if (enums) {
                        if (enums.length === 1) {
                            merged.const = enums[0];
                            delete merged.enum;
                        } else {
                            merged.enum = enums;
                            delete merged.const;
                        }
                    }
                }
            }
        }
    }

    return output;
}

function mergeConstsAndEnums(a: Definition, b: Definition): RawType[] | undefined {
    // NOTE: const is basically a syntactic sugar for an enum with a single element.
    const enumA = a.const !== undefined ? [a.const] : a.enum;
    const enumB = b.const !== undefined ? [b.const] : b.enum;

    if (!enumA && enumB) {
        return enumB;
    } else if (enumA && !enumB) {
        return enumA;
    } else if (enumA && enumB) {
        return intersectionOfArrays(enumA, enumB);
    } else {
        return undefined;
    }
}
