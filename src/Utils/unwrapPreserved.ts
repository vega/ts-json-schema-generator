import { AliasType } from "../Type/AliasType.js";
import { AnnotatedType } from "../Type/AnnotatedType.js";
import { ArrayType } from "../Type/ArrayType.js";
import type { BaseType } from "../Type/BaseType.js";
import { DefinitionType } from "../Type/DefinitionType.js";
import { FunctionType } from "../Type/FunctionType.js";
import { IntersectionType } from "../Type/IntersectionType.js";
import { ObjectProperty, ObjectType } from "../Type/ObjectType.js";
import { OptionalType } from "../Type/OptionalType.js";
import { PreservedType } from "../Type/PreservedType.js";
import { ReferenceType } from "../Type/ReferenceType.js";
import { RestType } from "../Type/RestType.js";
import { TupleType } from "../Type/TupleType.js";
import { UnionType } from "../Type/UnionType.js";

/**
 * Replaces each preserved `Date` or `Promise` with the type the schema emits. Conditional checks keep the
 * declared form, and every other use has to see the schema form again.
 */
export function unwrapPreserved(type: BaseType, seen = new Map<BaseType, BaseType>()): BaseType {
    const cached = seen.get(type);
    if (cached) {
        return cached;
    }

    if (type instanceof PreservedType) {
        const schema = unwrapPreserved(type.getSchema(), seen);
        seen.set(type, schema);
        return schema;
    }

    if (type instanceof AliasType) {
        const alias = new AliasType(type.getId(), type.getType());
        seen.set(type, alias);
        alias.setType(unwrapPreserved(type.getType(), seen));
        return alias;
    }

    if (type instanceof DefinitionType) {
        const definition = new DefinitionType(type.getName(), type.getType());
        seen.set(type, definition);
        definition.setType(unwrapPreserved(type.getType(), seen));
        return definition;
    }

    if (type instanceof AnnotatedType) {
        const annotated = new AnnotatedType(type.getType(), type.getAnnotations(), type.isNullable());
        seen.set(type, annotated);
        annotated.setType(unwrapPreserved(type.getType(), seen));
        return annotated;
    }

    if (type instanceof ReferenceType) {
        if (!type.hasType()) {
            return type;
        }
        const reference = new ReferenceType();
        seen.set(type, reference);
        reference.setId(type.getId());
        reference.setName(type.getName());
        reference.setType(unwrapPreserved(type.getType(), seen));
        return reference;
    }

    if (type instanceof ArrayType) {
        const array = new ArrayType(type.getItem());
        seen.set(type, array);
        array.setItem(unwrapPreserved(type.getItem(), seen));
        return array;
    }

    if (type instanceof OptionalType) {
        const optional = new OptionalType(type.getType());
        seen.set(type, optional);
        optional.setType(unwrapPreserved(type.getType(), seen));
        return optional;
    }

    if (type instanceof RestType) {
        const rest = new RestType(type.getType(), type.getTitle());
        seen.set(type, rest);
        rest.setType(unwrapPreserved(type.getType(), seen));
        return rest;
    }

    if (type instanceof TupleType) {
        const tuple = new TupleType(type.getTypes());
        seen.set(type, tuple);
        tuple.setTypes(type.getTypes().map((item) => unwrapPreserved(item, seen)));
        return tuple;
    }

    if (type instanceof UnionType) {
        const union = new UnionType(type.getTypes());
        seen.set(type, union);
        union.setTypes(type.getTypes().map((item) => unwrapPreserved(item, seen)));
        return union;
    }

    if (type instanceof IntersectionType) {
        const intersection = new IntersectionType(type.getTypes());
        seen.set(type, intersection);
        intersection.setTypes(type.getTypes().map((item) => unwrapPreserved(item, seen)));
        return intersection;
    }

    if (type instanceof FunctionType) {
        const func = type.mapKnownTypes((item) => unwrapPreserved(item, seen));
        seen.set(type, func);
        return func;
    }

    if (type instanceof ObjectType) {
        const object = new ObjectType(
            type.getId(),
            type.getBaseTypes(),
            type.getProperties(),
            type.getAdditionalProperties(),
            type.getNonPrimitive(),
            type.hasNumericIndex(),
            type.getMethods(),
        );
        seen.set(type, object);
        const additional = type.getAdditionalProperties();
        object.replaceMembers(
            type.getBaseTypes().map((item) => unwrapPreserved(item, seen)),
            type
                .getProperties()
                .map(
                    (property) =>
                        new ObjectProperty(
                            property.getName(),
                            unwrapPreserved(property.getType(), seen),
                            property.isRequired(),
                        ),
                ),
            typeof additional === "boolean" ? additional : unwrapPreserved(additional, seen),
            type
                .getMethods()
                .map(
                    (method) =>
                        new ObjectProperty(
                            method.getName(),
                            unwrapPreserved(method.getType(), seen),
                            method.isRequired(),
                        ),
                ),
        );
        return object;
    }

    return type;
}
