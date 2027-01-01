import type { JSONSchema7Definition } from "json-schema";
import type { Definition } from "../Schema/Definition.js";
import type { RawTypeName } from "../Schema/RawType.js";
import type { BaseType } from "../Type/BaseType.js";
import type { TypeFormatter } from "../TypeFormatter.js";
import { uniqueArray } from "./uniqueArray.js";
import { deepMerge } from "./deepMerge.js";
import { derefType } from "./derefType.js";

function additionalPropsDefinition(props?: Definition): boolean {
    // `false` still has to enter the merge: it means no extra properties, not "no schema".
    return props !== undefined && props !== true;
}

// TODO: Can we do this at parse time? See heritage clause in interfaces.
// TODO: We really only need this if the children use additionalProperties: false.
export function getAllOfDefinitionReducer(childTypeFormatter: TypeFormatter) {
    // combine object instead of using allOf because allOf does not work well with additional properties
    return (definition: Definition, baseType: BaseType): Definition => {
        const other = childTypeFormatter.getDefinition(derefType(baseType));

        if (typeof definition !== "object") {
            return definition ? (typeof other === "object" ? { ...other } : other) : false;
        }
        if (typeof other !== "object") {
            // `true` adds no constraint. `false` makes the intersection accept nothing.
            return other ? definition : false;
        }

        definition.properties = deepMerge(other.properties || {}, definition.properties || {});

        if (other.patternProperties) {
            definition.patternProperties = { ...other.patternProperties, ...definition.patternProperties };
        }

        if (
            additionalPropsDefinition(definition.additionalProperties) &&
            additionalPropsDefinition(other.additionalProperties)
        ) {
            // additional properties is false only if all children also set additional properties to false
            // collect additional properties and merge into a single definition
            let additionalProps: JSONSchema7Definition[] = [];
            let additionalTypes: RawTypeName[] = [];
            const addAdditionalProps = (addProps: Definition | undefined) => {
                if (addProps && typeof addProps === "object") {
                    if (addProps.anyOf) {
                        for (const prop of addProps.anyOf) {
                            if (typeof prop === "object" && prop.type) {
                                additionalTypes = additionalTypes.concat(
                                    Array.isArray(prop.type) ? prop.type : [prop.type],
                                );
                            } else {
                                additionalProps.push(prop);
                            }
                        }
                    } else if (addProps.type) {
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
                    anyOf: additionalProps,
                };
            } else if (additionalProps.length === 1) {
                if (typeof additionalProps[0] === "object" && Object.keys(additionalProps[0]).length === 0) {
                    delete definition.additionalProperties;
                } else {
                    definition.additionalProperties = additionalProps[0];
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
    };
}
