import type { JSONSchema7Definition } from "json-schema";
import type { Definition } from "../Schema/Definition.js";
import type { RawTypeName } from "../Schema/RawType.js";
import type { BaseType } from "../Type/BaseType.js";
import type { TypeFormatter } from "../TypeFormatter.js";
import { uniqueArray } from "./uniqueArray.js";
import { deepMerge } from "./deepMerge.js";
import { derefType } from "./derefType.js";

function additionalPropsDefinition(props?: boolean | Definition): props is Definition {
    return props !== undefined && props !== true;
}

/**
 * The merged property keeps the earlier schema, including an intersected enum. A later declaration can still
 * replace the documentation and the pattern written on that property.
 */
function overrideAnnotations(
    merged: { [key: string]: JSONSchema7Definition },
    later: { [key: string]: JSONSchema7Definition },
): void {
    for (const key of Object.keys(later)) {
        const source = later[key];
        const target = merged[key];
        if (typeof source !== "object" || source === null || typeof target !== "object" || target === null) {
            continue;
        }

        if (Object.hasOwn(source, "title")) {
            target.title = source.title;
        }
        if (Object.hasOwn(source, "description")) {
            target.description = source.description;
        }
        if (Object.hasOwn(source, "pattern")) {
            target.pattern = source.pattern;
        }
        if (Object.hasOwn(source, "format")) {
            target.format = source.format;
        }
        if (Object.hasOwn(source, "$comment")) {
            target.$comment = source.$comment;
        }
        if (Object.hasOwn(source, "$id")) {
            target.$id = source.$id;
        }
        if (Object.hasOwn(source, "examples")) {
            target.examples = source.examples;
        }
        if (Object.hasOwn(source, "default")) {
            target.default = source.default;
        }
        if (Object.hasOwn(source, "readOnly")) {
            target.readOnly = source.readOnly;
        }
        if (Object.hasOwn(source, "writeOnly")) {
            target.writeOnly = source.writeOnly;
        }
        if (Object.hasOwn(source, "contentMediaType")) {
            target.contentMediaType = source.contentMediaType;
        }
        if (Object.hasOwn(source, "contentEncoding")) {
            target.contentEncoding = source.contentEncoding;
        }
    }
}

// TODO: Can we do this at parse time? See heritage clause in interfaces.
// TODO: We really only need this if the children use additionalProperties: false.
export function getAllOfDefinitionReducer(childTypeFormatter: TypeFormatter, laterOverrides = false) {
    // combine object instead of using allOf because allOf does not work well with additional properties
    return (definition: Definition, baseType: BaseType): Definition => {
        const other = childTypeFormatter.getDefinition(derefType(baseType));
        const earlierProperties = definition.properties || {};

        definition.properties = deepMerge(other.properties || {}, earlierProperties);
        if (laterOverrides) {
            overrideAnnotations(definition.properties, other.properties || {});
        }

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
            const addAdditionalProps: (addProps: Definition) => void = (addProps: Definition) => {
                if (addProps) {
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
                if (Object.keys(additionalProps[0]).length === 0) {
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
