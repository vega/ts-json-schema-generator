import { ExpectationFailedError } from "../Error/Errors.js";
import { AnyType } from "../Type/AnyType.js";
import { ArrayType } from "../Type/ArrayType.js";
import type { BaseType } from "../Type/BaseType.js";
import { EnumType } from "../Type/EnumType.js";
import { IntersectionType } from "../Type/IntersectionType.js";
import { NullType } from "../Type/NullType.js";
import type { ObjectProperty } from "../Type/ObjectType.js";
import { ObjectType } from "../Type/ObjectType.js";
import { OptionalType } from "../Type/OptionalType.js";
import { TupleType } from "../Type/TupleType.js";
import { UndefinedType } from "../Type/UndefinedType.js";
import { UnionType } from "../Type/UnionType.js";
import { UnknownType } from "../Type/UnknownType.js";
import { VoidType } from "../Type/VoidType.js";
import { derefType } from "./derefType.js";
import { PreservedType } from "../Type/PreservedType.js";
import type { LiteralValue } from "../Type/LiteralType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { StringType } from "../Type/StringType.js";
import { NumberType } from "../Type/NumberType.js";
import { BooleanType } from "../Type/BooleanType.js";
import { InferType } from "../Type/InferType.js";
import { RestType } from "../Type/RestType.js";
import { NeverType } from "../Type/NeverType.js";
import { FunctionType } from "../Type/FunctionType.js";
import { ReferenceType } from "../Type/ReferenceType.js";

/**
 * Returns the combined types from the given intersection. Currently only object types are combined. Maybe more
 * types needs to be combined to properly support complex intersections.
 *
 * @param intersection - The intersection type to combine.
 * @return The combined types within the intersection.
 */
function combineIntersectingTypes(intersection: IntersectionType): BaseType[] {
    const objectTypes: ObjectType[] = [];
    const combined = intersection.getTypes().filter((type) => {
        if (type instanceof ObjectType) {
            objectTypes.push(type);
        } else {
            return true;
        }
        return false;
    });
    if (objectTypes.length === 1) {
        combined.push(objectTypes[0]);
    } else if (objectTypes.length > 1) {
        combined.push(new ObjectType(`combined-objects-${intersection.getId()}`, objectTypes, [], false));
    }
    return combined;
}

/**
 * Returns all object properties of the given type and all its base types.
 *
 * @param type - The type for which to return the properties. If type is not an object type or object has no properties
 *               Then an empty list ist returned.
 * @return All object properties of the type. Empty if none.
 */
function getObjectProperties(type: BaseType): ObjectProperty[] {
    type = deref(type);
    const properties = [];
    if (type instanceof ObjectType) {
        properties.push(...type.getProperties(), ...type.getMethods());
        for (const baseType of type.getBaseTypes()) {
            properties.push(...getObjectProperties(baseType));
        }
    }
    return properties;
}

// Shared so that checks against the primitive of a literal hit the result cache.
const stringType = new StringType();
const numberType = new NumberType();
const booleanType = new BooleanType();

const nullOrUndefinedType = new UnionType([new UndefinedType(), new NullType()]);

/**
 * Returns whether the given type or one of its base types has a property, like `getObjectProperties(type).length > 0`.
 */
function hasObjectProperties(type: BaseType): boolean {
    type = deref(type);
    return (
        type instanceof ObjectType &&
        (type.getProperties().length > 0 ||
            type.getMethods().length > 0 ||
            type.getBaseTypes().some((baseType) => hasObjectProperties(baseType)))
    );
}

/** Maps the names of the given properties to the first property with that name. */
function getMembersByName(properties: readonly ObjectProperty[]): Map<string, ObjectProperty> {
    const byName = new Map<string, ObjectProperty>();
    for (const property of properties) {
        const name = property.getName();
        if (!byName.has(name)) {
            byName.set(name, property);
        }
    }
    return byName;
}

function getPrimitiveType(value: LiteralValue) {
    switch (typeof value) {
        case "string":
            return stringType;
        case "number":
            return numberType;
        case "boolean":
            return booleanType;
        default:
            throw new ExpectationFailedError(`Unexpected literal value of type "${typeof value}"`);
    }
}

/**
 * Results of checks that started without outer types, by dereferenced target and source. Only checks that neither
 * inferred a type nor met a reference that is still being created are stored: the result of such a check depends on
 * nothing but the two type objects, which do not change. Checks that infer must run again to fill the infer map, and
 * a reference can be resolved later, which can change the result.
 */
const results = new WeakMap<BaseType, WeakMap<BaseType, boolean>>();

/** Counts the events that make a running check impossible to cache. */
let uncacheableEvents = 0;

function deref(type: BaseType): BaseType {
    type = derefType(type);
    if (type instanceof ReferenceType) {
        uncacheableEvents++;
    }
    return type;
}

/**
 * Checks if given source type is assignable to given target type.
 *
 * The logic of this function is heavily inspired by
 * https://github.com/runem/ts-simple-type/blob/master/src/is-assignable-to-simple-type.ts
 *
 * @param source      - The source type.
 * @param target      - The target type.
 * @param inferMap    - Optional parameter that keeps track of the inferred types.
 * @param insideTypes - Optional parameter used internally to solve circular dependencies.
 * @return True if source type is assignable to target type.
 */
export function isAssignableTo(
    target: BaseType,
    source: BaseType,
    inferMap: Map<string, BaseType> = new Map(),
    insideTypes: Set<BaseType> = new Set(),
): boolean {
    // Two preserved promises are assignable when their awaited types are. The declared interface keeps the type
    // argument inside methods, and comparing those methods does not bind `infer`.
    if (target instanceof PreservedType && source instanceof PreservedType) {
        return isAssignableTo(target.getSchema(), source.getSchema(), inferMap, insideTypes);
    }

    // Dereference source and target. `infer` keeps a preserved `Date` or `Promise`, because the schema form is
    // restored only after the conditional has finished comparing the declared types.
    const inferredSource = source instanceof PreservedType ? source : deref(source);
    source = deref(source);
    target = deref(target);

    if (insideTypes.size > 0) {
        return isDerefedAssignableTo(target, source, inferMap, insideTypes, inferredSource);
    }

    let resultsOfTarget = results.get(target);
    const cached = resultsOfTarget?.get(source);
    if (cached !== undefined) {
        return cached;
    }

    const eventsBefore = uncacheableEvents;
    const result = isDerefedAssignableTo(target, source, inferMap, insideTypes, inferredSource);
    if (uncacheableEvents === eventsBefore) {
        if (resultsOfTarget === undefined) {
            resultsOfTarget = new WeakMap();
            results.set(target, resultsOfTarget);
        }
        resultsOfTarget.set(source, result);
    }
    return result;
}

function isDerefedAssignableTo(
    target: BaseType,
    source: BaseType,
    inferMap: Map<string, BaseType>,
    insideTypes: Set<BaseType>,
    inferredSource: BaseType,
): boolean {
    // Type "never" can be assigned to anything
    if (source instanceof NeverType) {
        return true;
    }

    // Nothing can be assigned to "never"
    if (target instanceof NeverType) {
        return false;
    }

    // Infer type can become anything
    if (target instanceof InferType) {
        uncacheableEvents++;
        const key = target.getName();
        const infer = inferMap.get(key);

        if (infer === undefined) {
            inferMap.set(key, inferredSource);
        } else {
            inferMap.set(key, new UnionType([infer, inferredSource]));
        }

        return true;
    }

    // Function types: compare parameters and return types, supporting infer in both positions
    // (e.g. Parameters<T> uses (...args: infer P) => any, ReturnType<T> uses (...args: any) => infer R)
    if (target instanceof FunctionType) {
        if (source instanceof FunctionType) {
            const targetArgs = target.getNamedArguments();
            const sourceArgs = source.getNamedArguments();

            if (targetArgs instanceof InferType) {
                // Populates inferMap with the inferred parameter type
                isAssignableTo(targetArgs, sourceArgs ?? new NeverType(), inferMap, insideTypes);
            } else {
                const targetProps = targetArgs ? getObjectProperties(targetArgs) : [];
                // All-any params (e.g. (...args: any)) match any function signature
                const targetParamsAcceptAny =
                    targetProps.length === 0 || targetProps.every((p) => deref(p.getType()) instanceof AnyType);

                // A target without arguments has no properties, so it accepts any arguments.
                if (targetArgs && !targetParamsAcceptAny) {
                    const argsAssignable = isAssignableTo(
                        targetArgs,
                        sourceArgs ?? new NeverType(),
                        inferMap,
                        insideTypes,
                    );
                    if (!argsAssignable) {
                        return false;
                    }
                }
            }

            const targetReturn = target.getReturnType();
            const sourceReturn = source.getReturnType();
            if (targetReturn && sourceReturn) {
                return isAssignableTo(targetReturn, sourceReturn, inferMap, insideTypes);
            }

            return true;
        }

        return false;
    }

    // Check for simple type equality. The same object has the same ID, except a reference without one, whose getId
    // throws.
    if ((source === target && !(source instanceof ReferenceType)) || source.getId() === target.getId()) {
        return true;
    }

    /** Don't check types when already inside them. This solves circular dependencies. */
    if (insideTypes.has(source) || insideTypes.has(target)) {
        return true;
    }

    // Assigning from or to any-type is always possible
    if (source instanceof AnyType || target instanceof AnyType) {
        return true;
    }

    // assigning to unknown type is always possible
    if (target instanceof UnknownType) {
        return true;
    }

    // 'null', or 'undefined' can be assigned to the void
    if (target instanceof VoidType) {
        return source instanceof NullType || source instanceof UndefinedType;
    }

    // Union and enum type is assignable to target when all types in the union/enum are assignable to it
    if (source instanceof UnionType || source instanceof EnumType) {
        return source.getTypes().every((type) => isAssignableTo(target, type, inferMap, insideTypes));
    }

    // When source is an intersection type then it can be assigned to target if any of the sub types matches. Object
    // types within the intersection must be combined first
    if (source instanceof IntersectionType) {
        return combineIntersectingTypes(source).some((type) => isAssignableTo(target, type, inferMap, insideTypes));
    }

    // For arrays check if item types are assignable
    if (target instanceof ArrayType) {
        const targetItemType = target.getItem();
        if (source instanceof ArrayType) {
            return isAssignableTo(targetItemType, source.getItem(), inferMap, insideTypes);
        } else if (source instanceof TupleType) {
            return isAssignableTo(targetItemType, new UnionType(source.getTypes()), inferMap, insideTypes);
        } else {
            return false;
        }
    }

    // When target is a union or enum type then check if source type can be assigned to any variant
    if (target instanceof UnionType || target instanceof EnumType) {
        return target.getTypes().some((type) => isAssignableTo(type, source, inferMap, insideTypes));
    }

    // When target is an intersection type then source can be assigned to it if it matches all sub types. Object
    // types within the intersection must be combined first
    if (target instanceof IntersectionType) {
        return combineIntersectingTypes(target).every((type) => isAssignableTo(type, source, inferMap, insideTypes));
    }

    // Check literal types
    if (source instanceof LiteralType) {
        return isAssignableTo(target, getPrimitiveType(source.getValue()), inferMap);
    }

    if (target instanceof ObjectType) {
        // primitives are not assignable to `object`
        if (
            target.getNonPrimitive() &&
            (source instanceof NumberType || source instanceof StringType || source instanceof BooleanType)
        ) {
            return false;
        }

        // Other sources only need to know whether the target has properties, which avoids collecting them.
        if (!(source instanceof ObjectType || source instanceof ArrayType || source instanceof TupleType)) {
            return hasObjectProperties(target)
                ? false
                : !isAssignableTo(nullOrUndefinedType, source, inferMap, insideTypes);
        }

        const targetMembers = getObjectProperties(target);
        if (targetMembers.length === 0) {
            // When target object is empty then anything except null and undefined can be assigned to it
            return !isAssignableTo(nullOrUndefinedType, source, inferMap, insideTypes);
        } else if (source instanceof ObjectType) {
            const sourceMembers = getObjectProperties(source);
            const sourceMembersByName = getMembersByName(sourceMembers);
            const targetMembersByName = getMembersByName(targetMembers);

            // Check if target has properties in common with source
            const inCommon = [...targetMembersByName.keys()].some((name) => sourceMembersByName.has(name));

            return (
                targetMembers.every((targetMember) => {
                    // Make sure that every required property in target type is present
                    const sourceMember = sourceMembersByName.get(targetMember.getName());
                    return sourceMember === undefined ? inCommon && !targetMember.isRequired() : true;
                }) &&
                sourceMembers.every((sourceMember) => {
                    const targetMember = targetMembersByName.get(sourceMember.getName());
                    if (targetMember === undefined) {
                        return true;
                    }
                    const targetMemberType = deref(targetMember.getType());
                    const sourceMemberType = deref(sourceMember.getType());
                    // Type literals store a method as its return type. Only a method signature uses that form.
                    if (
                        targetMemberType instanceof FunctionType &&
                        targetMemberType.isMethod() &&
                        !(sourceMemberType instanceof FunctionType)
                    ) {
                        const returned = targetMemberType.getReturnType();
                        return returned
                            ? isAssignableTo(
                                  returned,
                                  sourceMemberType,
                                  inferMap,
                                  new Set(insideTypes).add(source).add(target),
                              )
                            : true;
                    }
                    // The other direction still has to match the return type stored by the type literal.
                    if (
                        sourceMemberType instanceof FunctionType &&
                        sourceMemberType.isMethod() &&
                        !(targetMemberType instanceof FunctionType)
                    ) {
                        const returned = sourceMemberType.getReturnType();
                        return returned
                            ? isAssignableTo(
                                  targetMemberType,
                                  returned,
                                  inferMap,
                                  new Set(insideTypes).add(source).add(target),
                              )
                            : false;
                    }
                    return isAssignableTo(
                        targetMember.getType(),
                        sourceMember.getType(),
                        inferMap,
                        new Set(insideTypes).add(source).add(target),
                    );
                })
            );
        }

        const isArrayLikeType = source instanceof ArrayType || source instanceof TupleType;
        if (isArrayLikeType) {
            const lengthPropType = targetMembers
                .find((prop) => prop.getName() === "length" && prop.isRequired())
                ?.getType();

            if (source instanceof ArrayType) {
                return lengthPropType instanceof NumberType;
            }

            if (source instanceof TupleType) {
                if (lengthPropType instanceof LiteralType) {
                    const types = source.getTypes();
                    const lengthPropValue = lengthPropType.getValue();
                    return types.length === lengthPropValue;
                }
            }
        }
    }

    // Check if tuple types are compatible
    if (target instanceof TupleType) {
        if (source instanceof TupleType) {
            const sourceMembers = source.getTypes();
            const targetMembers = target.getTypes();

            // TODO: Currently, the final element of the target tuple may be a
            // rest type. However, since TypeScript 4.0, a tuple may contain
            // multiple rest types at arbitrary locations.
            return targetMembers.every((targetMember, i) => {
                const numTarget = targetMembers.length;
                const numSource = sourceMembers.length;

                if (i === numTarget - 1) {
                    if (numTarget <= numSource + 1) {
                        if (targetMember instanceof RestType) {
                            const remaining: BaseType[] = [];
                            for (let j = i; j < numSource; j++) {
                                remaining.push(sourceMembers[j]);
                            }
                            return isAssignableTo(
                                targetMember.getType(),
                                new TupleType(remaining),
                                inferMap,
                                insideTypes,
                            );
                        }
                        // The type cannot be assigned if more than one source
                        // member is remaining and the final target type is not
                        // a rest type.
                        else if (numTarget < numSource) {
                            return false;
                        }
                    }
                }

                const sourceMember = sourceMembers[i];
                if (targetMember instanceof OptionalType) {
                    if (sourceMember) {
                        return (
                            isAssignableTo(targetMember, sourceMember, inferMap, insideTypes) ||
                            isAssignableTo(targetMember.getType(), sourceMember, inferMap, insideTypes)
                        );
                    } else {
                        return true;
                    }
                } else {
                    if (sourceMember === undefined) {
                        return false;
                    }
                    return isAssignableTo(targetMember, sourceMember, inferMap, insideTypes);
                }
            });
        }
    }

    return false;
}
