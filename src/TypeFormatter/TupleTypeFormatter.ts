import type { Definition } from "../Schema/Definition.js";
import type { SubTypeFormatter } from "../SubTypeFormatter.js";
import { AnnotatedType } from "../Type/AnnotatedType.js";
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

/**
 * Returns the type of the items of a rest element, or `undefined` if it is not an array.
 */
function getRestItemType(restType: RestType): BaseType | undefined {
    const resolvedType = derefType(restType.getType());
    if (!(resolvedType instanceof ArrayType)) {
        return undefined;
    }
    const title = restType.getTitle();
    return title !== null ? new AnnotatedType(resolvedType.getItem(), { title }, false) : resolvedType.getItem();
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

        // `[A, ...(B[] | C[])]` is `[A, ...B[]] | [A, ...C[]]`, so format one tuple per union member.
        const restUnion = restType && derefType(restType.getType());
        if (restUnion instanceof UnionType) {
            return {
                anyOf: restUnion
                    .getTypes()
                    .map((member) =>
                        this.getDefinition(
                            new TupleType(
                                subTypes.map((t) => (t === restType ? new RestType(member, restType.getTitle()) : t)),
                            ),
                        ),
                    ),
            };
        }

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
                ...(restType ? null : { maxItems: requiredElements.length + optionalElements.length }),
            };
        }

        // Elements after a rest element, e.g. `boolean` in `[string, ...number[], boolean]`.
        const restIndex = subTypes.findIndex((t) => t instanceof RestType);
        if (restIndex !== -1 && restIndex < subTypes.length - 1) {
            return this.getNonTrailingRestDefinition(subTypes, restIndex, requiredElements.length);
        }

        const requiredDefinitions = requiredElements.map((item) => this.childTypeFormatter.getDefinition(item));
        const optionalDefinitions = optionalElements.map((item) => this.childTypeFormatter.getDefinition(item));
        const itemsTotal = requiredDefinitions.length + optionalDefinitions.length;
        const additionalItems =
            restType !== undefined ? getRestAdditionalItems(restType, this.childTypeFormatter) : undefined;

        return {
            type: "array",
            minItems: requiredDefinitions.length,
            ...(itemsTotal ? { items: requiredDefinitions.concat(optionalDefinitions) } : null), // with items
            ...(!itemsTotal && additionalItems ? { items: additionalItems } : null), // with only rest param
            ...(!itemsTotal && !additionalItems ? { maxItems: 0 } : null), // empty
            ...(additionalItems && !Array.isArray(additionalItems) && itemsTotal ? { additionalItems } : null), // with rest items
            ...(!additionalItems && itemsTotal ? { maxItems: itemsTotal } : null), // without rest
        };
    }

    /**
     * JSON Schema can only describe items by their position from the start of the array, so the elements that follow
     * a rest element cannot be pinned to the end. They are allowed anywhere after the leading elements instead, together
     * with the items of the rest element, and `minItems` still counts them. Valid tuples are never rejected.
     */
    protected getNonTrailingRestDefinition(
        subTypes: readonly BaseType[],
        restIndex: number,
        minItems: number,
    ): Definition {
        const leadingDefinitions = subTypes
            .slice(0, restIndex)
            .map((item) => this.childTypeFormatter.getDefinition(item));

        const tailTypes: BaseType[] = [];
        let hasUnknownRest = false;
        for (const item of subTypes.slice(restIndex)) {
            if (item instanceof RestType) {
                const restItemType = getRestItemType(item);
                if (restItemType) {
                    tailTypes.push(restItemType);
                } else {
                    hasUnknownRest = true;
                }
            } else {
                tailTypes.push(item instanceof OptionalType ? item.getType() : item);
            }
        }

        const tailDefinition = hasUnknownRest
            ? undefined
            : this.childTypeFormatter.getDefinition(new UnionType(tailTypes).normalize());

        if (!leadingDefinitions.length) {
            return { type: "array", minItems, ...(tailDefinition ? { items: tailDefinition } : {}) };
        }

        return {
            type: "array",
            minItems,
            items: leadingDefinitions,
            ...(tailDefinition ? { additionalItems: tailDefinition } : {}),
        };
    }

    public getChildren(type: TupleType): BaseType[] {
        return uniqueArray(
            type
                .getTypes()
                .filter(notNever)
                .flatMap((item) => this.childTypeFormatter.getChildren(item)),
        );
    }
}
