import type { JSONSchema7Definition } from "json-schema";
import type { Definition } from "../Schema/Definition.js";
import type { RawType, RawTypeName } from "../Schema/RawType.js";
import { intersectionOfArrays } from "./intersectionOfArrays.js";
import { uniqueArray } from "./uniqueArray.js";

/**
 * Merges property definitions, recursively combining inline objects.
 *
 * @param a - lhs to merge.
 * @param b - rhs to merge.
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

    for (const key of Object.keys(a)) {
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
                if (elementA.type === "object" && elementB.type === "object") {
                    mergeObjectDefinitions(merged, elementA);
                }
                if (elementA.type === elementB.type) {
                    const enums = mergeConstsAndEnums(elementA, elementB);
                    if (enums) {
                        if (enums.length === 0) {
                            Object.defineProperty(output, key, {
                                value: { not: {} },
                                enumerable: true,
                                writable: true,
                                configurable: true,
                            });
                        } else if (enums.length === 1) {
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

function additionalPropsDefinition(props?: boolean | Definition): props is Definition {
    return props !== undefined && props !== true;
}

function isBareTypeDefinition(
    definition: Definition,
): definition is Definition & { type: RawTypeName | RawTypeName[] } {
    return definition.type !== undefined && Object.keys(definition).every((key) => key === "type");
}

/** Combines object properties, required keys, and additional-property rules. Mutates definition. */
export function mergeObjectDefinitions(definition: Definition, other: Definition): Definition {
    definition.properties = deepMerge(other.properties || {}, definition.properties || {});

    if (other.patternProperties) {
        definition.patternProperties = deepMerge(other.patternProperties, definition.patternProperties || {});
    }

    if (
        additionalPropsDefinition(definition.additionalProperties) &&
        additionalPropsDefinition(other.additionalProperties)
    ) {
        // additional properties is false only if all children also set additional properties to false
        // collect additional properties and merge into a single definition
        let additionalProps: JSONSchema7Definition[] = [];
        let additionalTypes: RawTypeName[] = [];
        const addAdditionalProps: (addProps: Definition) => void = (addProps: Definition) => {
            if (addProps) {
                if (addProps.anyOf && Object.keys(addProps).every((key) => key === "anyOf")) {
                    for (const prop of addProps.anyOf) {
                        if (typeof prop === "object" && isBareTypeDefinition(prop)) {
                            additionalTypes = additionalTypes.concat(
                                Array.isArray(prop.type) ? prop.type : [prop.type],
                            );
                        } else {
                            additionalProps.push(prop);
                        }
                    }
                } else if (isBareTypeDefinition(addProps)) {
                    additionalTypes = additionalTypes.concat(
                        Array.isArray(addProps.type) ? addProps.type : [addProps.type],
                    );
                } else {
                    additionalProps.push(addProps);
                }
            }
        };

        addAdditionalProps(definition.additionalProperties);
        addAdditionalProps(other.additionalProperties);

        additionalTypes = uniqueArray(additionalTypes);
        additionalProps = uniqueArray(additionalProps);

        if (additionalTypes.length > 1) {
            additionalProps.push({
                type: additionalTypes,
            });
        } else if (additionalTypes.length === 1) {
            additionalProps.push({
                type: additionalTypes[0],
            });
        }

        if (additionalProps.length > 1) {
            definition.additionalProperties = {
                anyOf: additionalProps.map(cloneValue),
            };
        } else if (additionalProps.length === 1) {
            const single = additionalProps[0];
            if (typeof single === "object" && Object.keys(single).length === 0) {
                delete definition.additionalProperties;
            } else {
                definition.additionalProperties = cloneValue(single);
            }
        } else {
            definition.additionalProperties = false;
        }
    }

    if (other.required) {
        definition.required = uniqueArray((definition.required || []).concat(other.required)).sort();
    }

    if (
        (other.additionalProperties || other.additionalProperties === undefined) &&
        definition.additionalProperties === false
    ) {
        delete definition.additionalProperties;
    }

    return definition;
}
