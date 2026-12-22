import { translate } from "../NodeParser/IntersectionNodeParser.js";
import { AnyType } from "../Type/AnyType.js";
import { ArrayType } from "../Type/ArrayType.js";
import { BaseType } from "../Type/BaseType.js";
import { IntersectionType } from "../Type/IntersectionType.js";
import { LiteralType, type LiteralValue } from "../Type/LiteralType.js";
import { NumberType } from "../Type/NumberType.js";
import { type ObjectProperty, ObjectType } from "../Type/ObjectType.js";
import { OptionalType } from "../Type/OptionalType.js";
import { ReferenceType } from "../Type/ReferenceType.js";
import { RestType } from "../Type/RestType.js";
import type { StringType } from "../Type/StringType.js";
import { TupleType } from "../Type/TupleType.js";
import { UndefinedType } from "../Type/UndefinedType.js";
import { UnionType } from "../Type/UnionType.js";
import { derefAnnotatedType, derefType } from "./derefType.js";
import { preserveAnnotation } from "./preserveAnnotation.js";
import { uniqueArray } from "./uniqueArray.js";
import { uniqueTypeArray } from "./uniqueTypeArray.js";

function uniqueLiterals(types: LiteralType[]): LiteralType[] {
    const values = types.map((type) => type.getValue());
    return uniqueArray(values).map((value) => new LiteralType(value));
}

/** A mapped type can ask for every property of the declaration being created. Index its members only on demand. */
export function setObjectResolvers<M>(
    reference: ReferenceType,
    members: M[],
    name: (member: M) => string,
    properties: (selected: M[]) => ObjectProperty[] | undefined,
    bases: () => BaseType[],
    indexType?: () => BaseType | boolean,
): void {
    let index: Map<LiteralValue, M[]> | undefined;
    function byName() {
        return (index ??= members.reduce((groups, member) => {
            const key = name(member);
            return groups.set(key, [...(groups.get(key) ?? []), member]);
        }, new Map<LiteralValue, M[]>()));
    }

    reference.setKeyResolver(() => {
        const baseTypes = bases();
        return {
            keys: objectKeys([...byName().keys()], baseTypes),
            indexType: indexType ?? inheritedIndex(baseTypes),
        };
    });
    reference.setPropertyResolver((key) => {
        const props = properties(byName().get(key.getValue()) ?? []) ?? [];
        // Inherited members only matter when the member is not declared here.
        return getTypeByKey(new ObjectType(reference.getId(), props.length ? [] : bases(), props, false), key);
    });
}

function getTupleLength(type: TupleType): BaseType {
    const types = type.getTypes();
    if (types.some((it) => it instanceof RestType)) {
        return new NumberType();
    }

    const required = types.filter((it) => !(it instanceof OptionalType)).length;
    const lengths: LiteralType[] = [];
    for (let length = required; length <= types.length; length++) {
        lengths.push(new LiteralType(length));
    }

    return lengths.length === 1 ? lengths[0] : new UnionType(lengths);
}

function inheritedIndex(bases: readonly BaseType[]) {
    return bases.reduce<ReturnType<typeof getIndexType>>((found, base) => found ?? getIndexType(base), undefined);
}

/** The existence of an index signature is enough for keyof. Only T[K] needs its value. */
export function getIndexType(type: BaseType): (() => BaseType | boolean) | undefined {
    type = derefType(type);
    if (type instanceof ReferenceType) {
        return type.getPropertyKeys()?.indexType;
    }
    if (type instanceof ObjectType) {
        const index = type.getAdditionalProperties();
        return index instanceof BaseType ? () => index : inheritedIndex(type.getBaseTypes());
    }
    return undefined;
}

function objectKeys(names: LiteralValue[], bases: readonly BaseType[]): LiteralType[] {
    return uniqueLiterals([...names.map((name) => new LiteralType(name)), ...bases.flatMap(getTypeKeys)]);
}

export function getTypeKeys(type: BaseType): LiteralType[] {
    type = derefType(type);

    if (type instanceof IntersectionType) {
        return uniqueLiterals(type.getTypes().flatMap((subType) => getTypeKeys(subType)));
    }

    if (type instanceof UnionType) {
        const [firstKeys = [], ...otherKeys] = type.getTypes().map(getTypeKeys);
        return firstKeys.filter((key) =>
            otherKeys.every((keys) => keys.some((other) => other.getValue() === key.getValue())),
        );
    }

    if (type instanceof TupleType) {
        return type.getTypes().map((_it, idx) => new LiteralType(idx));
    }
    if (type instanceof ReferenceType) {
        return type.getPropertyKeys()?.keys ?? [];
    }
    if (type instanceof ObjectType) {
        return objectKeys(
            type.getProperties().map((it) => it.getName()),
            type.getBaseTypes(),
        );
    }

    return [];
}

/**
 * Returns whether `getTypeKeys(type)` has a key with the given value, without creating the keys.
 */
export function hasTypeKey(type: BaseType, value: LiteralValue): boolean {
    type = derefType(type);

    if (type instanceof IntersectionType) {
        return type.getTypes().some((subType) => hasTypeKey(subType, value));
    }

    if (type instanceof UnionType) {
        const types = type.getTypes();
        return types.length > 0 && types.every((subType) => hasTypeKey(subType, value));
    }

    if (type instanceof TupleType) {
        return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < type.getTypes().length;
    }
    if (type instanceof ReferenceType) {
        return getTypeKeys(type).some((key) => key.getValue() === value);
    }
    if (type instanceof ObjectType) {
        return (
            type.getProperties().some((property) => property.getName() === value) ||
            type.getBaseTypes().some((parentType) => hasTypeKey(parentType, value))
        );
    }

    return false;
}

export function getTypeByKey(type: BaseType, index: LiteralType | StringType | NumberType): BaseType | undefined {
    type = derefType(type);

    // Still a reference after dereferencing, so the type is being created.
    if (type instanceof ReferenceType) {
        if (index instanceof LiteralType) {
            return type.getPropertyType(index);
        }
        const additional = getIndexType(type)?.();
        return additional instanceof BaseType ? additional : undefined;
    }

    if (type instanceof IntersectionType || type instanceof UnionType) {
        let subTypes: BaseType[] = [];

        // we use the annotation from the first type so we need to get a reference to it
        let firstType: BaseType | undefined;

        for (const subType of type.getTypes()) {
            const subKeyType = getTypeByKey(subType, index);
            if (subKeyType) {
                subTypes.push(subKeyType);
                if (!firstType) {
                    firstType = subKeyType;
                }
            }
        }

        subTypes = uniqueTypeArray(subTypes);
        let returnType: BaseType | undefined = undefined;

        if (subTypes.length === 1) {
            return firstType;
        } else if (subTypes.length > 1) {
            if (type instanceof UnionType) {
                returnType = new UnionType(subTypes);
            } else {
                returnType = translate(subTypes);
            }
        }

        if (!returnType) {
            return undefined;
        }

        // `returnType` is only set when there are subtypes, so `firstType` is set too.
        return preserveAnnotation(firstType!, returnType);
    }

    if (type instanceof TupleType && index instanceof LiteralType) {
        if (index.getValue() === "length") {
            return getTupleLength(type);
        }
        return type.getTypes().find((it, idx) => idx === index.getValue());
    }
    if (type instanceof ArrayType && index instanceof NumberType) {
        return type.getItem();
    }
    if (type instanceof ObjectType) {
        if (index instanceof LiteralType) {
            const property = type.getProperties().find((it) => it.getName() === index.getValue());
            if (property) {
                const propertyType = property.getType();
                let newPropType = derefAnnotatedType(propertyType);
                if (!property.isRequired()) {
                    if (newPropType instanceof UnionType) {
                        if (!newPropType.getTypes().some((subType) => subType instanceof UndefinedType)) {
                            newPropType = new UnionType([...newPropType.getTypes(), new UndefinedType()]);
                        }
                    } else {
                        newPropType = new UnionType([newPropType, new UndefinedType()]);
                    }
                }

                return preserveAnnotation(propertyType, newPropType);
            }
        }

        for (const subType of type.getBaseTypes()) {
            const subKeyType = getTypeByKey(subType, index);
            if (subKeyType) {
                return subKeyType;
            }
        }

        const additionalProperty = type.getAdditionalProperties();
        if (additionalProperty instanceof BaseType) {
            return additionalProperty;
        } else if (additionalProperty === true) {
            return new AnyType();
        }

        return undefined;
    }

    return undefined;
}
