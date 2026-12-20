import type { Definition } from "../Schema/Definition.js";
import type { SubTypeFormatter } from "../SubTypeFormatter.js";
import { ArrayType } from "../Type/ArrayType.js";
import type { BaseType } from "../Type/BaseType.js";
import { OptionalType } from "../Type/OptionalType.js";
import { RestType } from "../Type/RestType.js";
import { TupleType } from "../Type/TupleType.js";
import { UnionType } from "../Type/UnionType.js";
import type { TypeFormatter } from "../TypeFormatter.js";
import { derefType } from "../Utils/derefType.js";
import { notNever } from "../Utils/notNever.js";
import { uniqueArray } from "../Utils/uniqueArray.js";
import { uniqueTypeArray } from "../Utils/uniqueTypeArray.js";

function collectRestElementTypes(restType: RestType): BaseType[] {
    const inner = derefType(restType.getType());
    if (inner instanceof ArrayType) {
        return [inner.getItem()];
    }
    if (inner instanceof TupleType) {
        return inner.getTypes().flatMap((t) => {
            if (t instanceof RestType) {
                return collectRestElementTypes(t);
            }
            return t instanceof OptionalType ? [t.getType()] : [t];
        });
    }
    return [restType.getType()];
}

function getRestAdditionalItems(
    restType: RestType,
    childTypeFormatter: TypeFormatter,
): Definition["items"] | undefined {
    const items = childTypeFormatter.getDefinition(restType).items;
    if (items !== undefined) {
        return items;
    }
    const resolvedType = derefType(restType.getType());
    if (!(resolvedType instanceof ArrayType)) {
        return undefined;
    }
    const resolvedDef = childTypeFormatter.getDefinition(resolvedType);
    return resolvedDef.items;
}

function uniformRestType(type: RestType, check_type: BaseType): boolean {
    const inner = type.getType();
    return (
        (inner instanceof ArrayType && inner.getItem().getId() === check_type.getId()) ||
        (inner instanceof TupleType &&
            inner.getTypes().every((tuple_type) => {
                if (tuple_type instanceof RestType) {
                    return uniformRestType(tuple_type, check_type);
                } else {
                    return tuple_type?.getId() === check_type.getId();
                }
            }))
    );
}

export class TupleTypeFormatter implements SubTypeFormatter {
    public constructor(protected childTypeFormatter: TypeFormatter) {}

    public supportsType(type: BaseType): boolean {
        return type instanceof TupleType;
    }

    public getDefinition(type: TupleType): Definition {
        const subTypes = type.getTypes().filter(notNever);

        const requiredElements = subTypes.filter((t) => !(t instanceof OptionalType) && !(t instanceof RestType));
        const optionalElements = subTypes.filter((t): t is OptionalType => t instanceof OptionalType);
        // NOTE: A maximum of one rest type is assumed.
        const restType = subTypes.find((t): t is RestType => t instanceof RestType);
        const firstItemType = requiredElements.length > 0 ? requiredElements[0] : optionalElements[0]?.getType();

        // Check whether the tuple is of any of the following forms:
        //   [A, A, A]
        //   [A, A, A?]
        //   [A?, A?]
        //   [A, A, A, ...A[]],
        const isUniformArray =
            firstItemType &&
            requiredElements.every((item) => item.getId() === firstItemType.getId()) &&
            optionalElements.every((item) => item.getType().getId() === firstItemType.getId()) &&
            (!restType || uniformRestType(restType, firstItemType));

        // If so, generate a simple array with minItems (and possibly maxItems) instead.
        if (isUniformArray) {
            return {
                type: "array",
                items: this.childTypeFormatter.getDefinition(firstItemType),
                minItems: requiredElements.length,
                ...(restType ? {} : { maxItems: requiredElements.length + optionalElements.length }),
            };
        }

        // In JSON Schema Draft-07, tuple `items` + `additionalItems` can only place a rest element at the end.
        // When a rest element is followed by other elements (e.g. `[string, ...number[], boolean]`),
        // keep fixed prefix positions in `items` and allow the rest + trailing types for remaining positions.
        const restIndex = subTypes.findIndex((t) => t instanceof RestType);
        if (restIndex !== -1 && restIndex < subTypes.length - 1) {
            const prefixTypes = subTypes.slice(0, restIndex);
            const prefixRequired = prefixTypes.filter((t) => !(t instanceof OptionalType));
            const prefixOptional = prefixTypes.filter((t): t is OptionalType => t instanceof OptionalType);
            const prefixDefinitions = prefixRequired
                .concat(prefixOptional)
                .map((item) => this.childTypeFormatter.getDefinition(item));

            const tailTypes = subTypes.slice(restIndex);
            const tailRequiredCount = tailTypes.filter(
                (t) => !(t instanceof OptionalType) && !(t instanceof RestType),
            ).length;
            const tailItemTypes = uniqueTypeArray(
                tailTypes.flatMap((t) => {
                    if (t instanceof RestType) {
                        return collectRestElementTypes(t);
                    }
                    return t instanceof OptionalType ? [t.getType()] : [t];
                }),
            );
            const tailItemType = tailItemTypes.length === 1 ? tailItemTypes[0] : new UnionType(tailItemTypes);
            const tailSchema = this.childTypeFormatter.getDefinition(tailItemType);
            const minItems = prefixRequired.length + tailRequiredCount;

            return {
                type: "array",
                minItems,
                ...(prefixDefinitions.length > 0
                    ? { items: prefixDefinitions, additionalItems: tailSchema }
                    : { items: tailSchema }),
            };
        }

        const requiredDefinitions = requiredElements.map((item) => this.childTypeFormatter.getDefinition(item));
        const optionalDefinitions = optionalElements.map((item) => this.childTypeFormatter.getDefinition(item));
        const itemsTotal = requiredDefinitions.length + optionalDefinitions.length;
        const additionalItems =
            restType !== undefined ? getRestAdditionalItems(restType, this.childTypeFormatter) : undefined;

        return {
            type: "array",
            minItems: requiredDefinitions.length,
            ...(itemsTotal ? { items: requiredDefinitions.concat(optionalDefinitions) } : {}), // with items
            ...(!itemsTotal && additionalItems ? { items: additionalItems } : {}), // with only rest param
            ...(!itemsTotal && !additionalItems ? { maxItems: 0 } : {}), // empty
            ...(additionalItems && !Array.isArray(additionalItems) && itemsTotal
                ? { additionalItems: additionalItems }
                : {}), // with rest items
            ...(!additionalItems && itemsTotal ? { maxItems: itemsTotal } : {}), // without rest
        };
    }

    public getChildren(type: TupleType): BaseType[] {
        return uniqueArray(
            type
                .getTypes()
                .filter(notNever)
                .reduce((result: BaseType[], item) => [...result, ...this.childTypeFormatter.getChildren(item)], []),
        );
    }
}
