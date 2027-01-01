import { translate } from "../NodeParser/IntersectionNodeParser.js";
import { AnyType } from "../Type/AnyType.js";
import { ArrayType } from "../Type/ArrayType.js";
import { BaseType } from "../Type/BaseType.js";
import { IntersectionType } from "../Type/IntersectionType.js";
import { LiteralType, type LiteralValue } from "../Type/LiteralType.js";
import { NumberType } from "../Type/NumberType.js";
import { ObjectType } from "../Type/ObjectType.js";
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
    if (type instanceof ObjectType) {
        const objectProperties = type.getProperties().map((it) => new LiteralType(it.getName()));
        const methodKeys = type.getMethods().map((it) => new LiteralType(it.getName()));
        return uniqueLiterals([
            ...objectProperties,
            ...methodKeys,
            ...type.getBaseTypes().flatMap((parentType) => getTypeKeys(parentType)),
        ]);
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
    if (type instanceof ObjectType) {
        return (
            type.getProperties().some((property) => property.getName() === value) ||
            type.getMethods().some((method) => method.getName() === value) ||
            type.getBaseTypes().some((parentType) => hasTypeKey(parentType, value))
        );
    }

    return false;
}

/**
 * Returns whether the object has a data property with this name. Methods are not data properties.
 */
export function hasPropertyKey(type: BaseType, value: LiteralValue): boolean {
    type = derefType(type);

    if (type instanceof IntersectionType) {
        return type.getTypes().some((subType) => hasPropertyKey(subType, value));
    }

    if (type instanceof UnionType) {
        const types = type.getTypes();
        return types.length > 0 && types.every((subType) => hasPropertyKey(subType, value));
    }

    if (type instanceof ObjectType) {
        return (
            type.getProperties().some((property) => property.getName() === value) ||
            type.getBaseTypes().some((parentType) => hasPropertyKey(parentType, value))
        );
    }

    return false;
}

export function getTypeByKey(type: BaseType, index: LiteralType | StringType | NumberType): BaseType | undefined {
    type = derefType(type);

    // Still a reference after dereferencing, so the type is being created.
    if (type instanceof ReferenceType) {
        return index instanceof LiteralType ? type.getPropertyType(index) : undefined;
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
            const property =
                type.getProperties().find((it) => it.getName() === index.getValue()) ??
                type.getMethods().find((it) => it.getName() === index.getValue());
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
