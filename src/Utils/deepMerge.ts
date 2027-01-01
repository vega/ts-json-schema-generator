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
    // Like `{ ...structuredClone(a), ...structuredClone(b) }`, without copying the values of a that b replaces.
    const entries: [string, JSONSchema7Definition][] = [];
    for (const key of Object.keys(a)) {
        entries.push([key, cloneValue(Object.hasOwn(b, key) ? b[key] : a[key])]);
    }
    for (const key of Object.keys(b)) {
        if (!Object.hasOwn(a, key)) {
            entries.push([key, cloneValue(b[key])]);
        }
    }
    const output = Object.fromEntries(entries);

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

/**
 * Copies plain objects and arrays like `structuredClone`, which is much slower for them. Other objects are left to
 * `structuredClone`.
 */
function cloneValue<T>(value: T): T {
    if (typeof value === "function" || typeof value === "symbol") {
        return structuredClone(value);
    }
    if (typeof value !== "object" || value === null) {
        return value;
    }

    const prototype: unknown = Object.getPrototypeOf(value);
    if (Array.isArray(value) && prototype === Array.prototype) {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- A copy has the type of the original.
        return value.map(cloneValue) as T;
    }
    if (prototype === Object.prototype || prototype === null) {
        // `fromEntries` creates an own `__proto__` key like `structuredClone`, where an assignment would set the
        // prototype.
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- A copy has the type of the original.
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cloneValue(item)])) as T;
    }
    return structuredClone(value);
}

function mergeConstsAndEnums(a: Definition, b: Definition): RawType[] | undefined {
    if (typeof a !== "object" || typeof b !== "object") {
        return undefined;
    }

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
