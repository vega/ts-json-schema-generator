import { isIdentifier, isTypeOperatorNode, isTypeReferenceNode, SyntaxKind, type MappedTypeNode } from "typescript/ast";
import { ExpectationFailedError } from "../Error/Errors.js";
import type { NodeParser } from "../NodeParser.js";
import { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { AnnotatedType } from "../Type/AnnotatedType.js";
import { AnyType } from "../Type/AnyType.js";
import { ArrayType } from "../Type/ArrayType.js";
import type { BaseType } from "../Type/BaseType.js";
import { DefinitionType } from "../Type/DefinitionType.js";
import type { EnumValue } from "../Type/EnumType.js";
import { EnumType } from "../Type/EnumType.js";
import { IntersectionType } from "../Type/IntersectionType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { NeverType } from "../Type/NeverType.js";
import { NumberType } from "../Type/NumberType.js";
import { FunctionType } from "../Type/FunctionType.js";
import { ObjectProperty, ObjectType } from "../Type/ObjectType.js";
import { OptionalType } from "../Type/OptionalType.js";
import { RestType } from "../Type/RestType.js";
import { StringType } from "../Type/StringType.js";
import { SymbolType } from "../Type/SymbolType.js";
import { TupleType } from "../Type/TupleType.js";
import { UnionType } from "../Type/UnionType.js";
import { derefAnnotatedType, derefType, isDeepLiteralUnion } from "../Utils/derefType.js";
import { getKey } from "../Utils/nodeKey.js";
import { preserveAnnotation } from "../Utils/preserveAnnotation.js";
import { removeUndefined } from "../Utils/removeUndefined.js";
import { uniqueTypeArray } from "../Utils/uniqueTypeArray.js";

function isOmittedMethod(type: BaseType): boolean {
    const value = derefType(derefAnnotatedType(type));
    return value instanceof FunctionType && value.getComment() === undefined && value.getNamedArguments() === undefined;
}

function isDistributable(type: BaseType): boolean {
    return (
        type instanceof ObjectType ||
        type instanceof IntersectionType ||
        type instanceof UnionType ||
        type instanceof ArrayType ||
        type instanceof TupleType
    );
}

export class MappedTypeNodeParser implements SubNodeParser {
    public constructor(
        protected childNodeParser: NodeParser,
        protected readonly additionalProperties: boolean,
    ) {}

    public supportsNode(node: MappedTypeNode): boolean {
        return node.kind === SyntaxKind.MappedType;
    }

    public createType(node: MappedTypeNode, context: Context): BaseType {
        const distributedType = this.distributeOverUnion(node, context);
        if (distributedType) {
            return distributedType;
        }

        const arrayType = this.mapArray(node, context);
        if (arrayType) {
            return arrayType;
        }

        const constraintType = this.childNodeParser.createType(node.typeParameter.constraint!, context);
        const keyListType = derefType(constraintType);
        const id = `indexed-type-${getKey(node, context)}`;

        if (keyListType instanceof UnionType) {
            // Key type resolves to a set of known properties
            return new ObjectType(
                id,
                [],
                this.getProperties(node, keyListType, context),
                this.getAdditionalProperties(node, keyListType, context),
            );
        }

        if (keyListType instanceof LiteralType) {
            // Key type resolves to single known property
            return new ObjectType(
                id,
                [],
                this.getProperties(node, new UnionType([keyListType]), context),
                this.additionalProperties,
            );
        }

        const maybeUnionType = this.childNodeParser.createType(
            node.type!,
            this.createSubContext(node, keyListType, context),
        );
        if (maybeUnionType instanceof UnionType && constraintType?.getId() === "number") {
            // Then we turn it into an array
            return new ArrayType(maybeUnionType);
        }

        if (
            keyListType instanceof StringType ||
            keyListType instanceof NumberType ||
            keyListType instanceof SymbolType ||
            keyListType instanceof AnyType
        ) {
            // Key type widens to `string`
            const type = this.childNodeParser.createType(node.type!, this.createSubContext(node, keyListType, context));
            // const resultType = type instanceof NeverType ? new NeverType() : new ObjectType(id, [], [], type);
            const resultType = new ObjectType(id, [], [], type, false, keyListType instanceof NumberType);
            if (resultType) {
                let annotations;

                if (constraintType instanceof AnnotatedType) {
                    annotations = constraintType.getAnnotations();
                } else if (constraintType instanceof DefinitionType) {
                    const childType = constraintType.getType();
                    if (childType instanceof AnnotatedType) {
                        annotations = childType.getAnnotations();
                    }
                }
                if (annotations) {
                    return new AnnotatedType(resultType, { propertyNames: annotations }, false);
                }
            }
            return resultType;
        }

        if (keyListType instanceof EnumType) {
            return new ObjectType(id, [], this.getValues(node, keyListType, context), this.additionalProperties);
        }

        if (keyListType instanceof NeverType) {
            return new ObjectType(id, [], [], this.additionalProperties);
        }

        throw new ExpectationFailedError(
            `Unexpected key type "${
                constraintType ? constraintType.getId() : constraintType
            }" for this node. (expected "UnionType" or "StringType")`,
            node,
        );
    }

    /**
     * A homomorphic mapped type (`{ [K in keyof T]: ... }` with a type parameter `T`) distributes over a union
     * argument, the same as in TypeScript: `Partial<A | B>` is `Partial<A> | Partial<B>`. Nested unions distribute
     * too, and union members that are not object-like map to themselves.
     */
    protected distributeOverUnion(node: MappedTypeNode, context: Context): BaseType | undefined {
        const parameterName = this.getHomomorphicParameterName(node, context);
        if (parameterName === undefined) {
            return undefined;
        }

        const argument = derefType(context.getArgument(parameterName));
        if (!(argument instanceof UnionType)) {
            return undefined;
        }

        return new UnionType(
            argument
                .getTypes()
                .map((member) =>
                    isDistributable(derefType(member))
                        ? this.createType(node, this.createMemberContext(context, parameterName, member))
                        : member,
                ),
        );
    }

    /**
     * A homomorphic mapped type maps the elements of an array or a tuple, the same as in TypeScript:
     * `Readonly<string[]>` is `readonly string[]` and `Partial<[string, number]>` is `[string?, number?]`. With an
     * `as` clause, the result is an object.
     */
    protected mapArray(node: MappedTypeNode, context: Context): BaseType | undefined {
        if (node.nameType) {
            return undefined;
        }

        const parameterName = this.getHomomorphicParameterName(node, context);
        if (parameterName === undefined) {
            return undefined;
        }

        const argument = derefType(context.getArgument(parameterName));
        if (argument instanceof ArrayType) {
            return new ArrayType(this.mapItem(node, context));
        } else if (argument instanceof TupleType) {
            return this.mapTuple(node, parameterName, argument, context);
        }

        return undefined;
    }

    /**
     * The type of the items of an array, which are mapped with the key `number`.
     */
    protected mapItem(node: MappedTypeNode, context: Context): BaseType {
        return this.childNodeParser.createType(node.type!, this.createSubContext(node, new NumberType(), context));
    }

    /**
     * The modifier of the mapped type decides which elements are optional, like for properties, so the elements are
     * mapped without being optional.
     */
    protected mapTuple(node: MappedTypeNode, parameterName: string, tuple: TupleType, context: Context): TupleType {
        const elements = tuple.getTypes();
        const elementTypes = elements.map((element) => (element instanceof OptionalType ? element.getType() : element));
        const tupleContext = this.createMemberContext(context, parameterName, new TupleType(elementTypes));

        return new TupleType(
            elements.map((element, index) => {
                // A rest element has no index of its own. It is an array, whose items are mapped like in an array.
                if (element instanceof RestType) {
                    const restContext = this.createMemberContext(context, parameterName, element.getType());
                    return new RestType(new ArrayType(this.mapItem(node, restContext)), element.getTitle());
                }

                const type = this.childNodeParser.createType(
                    node.type!,
                    this.createSubContext(node, new LiteralType(index), tupleContext),
                );

                return this.isMappedPropertyRequired(node, element instanceof OptionalType)
                    ? type
                    : new OptionalType(type);
            }),
        );
    }

    protected getHomomorphicParameterName(node: MappedTypeNode, context: Context): string | undefined {
        const constraint = node.typeParameter.constraint;
        if (
            !constraint ||
            !isTypeOperatorNode(constraint) ||
            constraint.operator !== SyntaxKind.KeyOfKeyword ||
            !isTypeReferenceNode(constraint.type) ||
            !isIdentifier(constraint.type.typeName)
        ) {
            return undefined;
        }

        const name = constraint.type.typeName.text;
        return context.getParameters().includes(name) ? name : undefined;
    }

    protected createMemberContext(context: Context, parameterName: string, member: BaseType): Context {
        const memberContext = new Context(context.getReference());

        for (const parameter of context.getParameters()) {
            memberContext.pushParameter(parameter);
            memberContext.pushArgument(parameter === parameterName ? member : context.getArgument(parameter));
        }

        return memberContext;
    }

    /**
     * In mapped types, questionToken can be:
     * - undefined: no optional modifier
     * - QuestionToken (?): add optional
     * - PlusToken (+?): add optional
     * - MinusToken (-?): remove optional (e.g. Required<T>) → property is required
     */
    protected isMappedPropertyRequired(node: MappedTypeNode, hasUndefinedInType: boolean): boolean {
        if (node.questionToken === undefined) {
            return !hasUndefinedInType;
        }
        if (node.questionToken.kind === SyntaxKind.MinusToken) {
            return true; // -? removes optional → output property is always required
        }
        return false;
    }

    protected mapKey(node: MappedTypeNode, rawKey: LiteralType, context: Context): BaseType {
        if (!node.nameType) {
            return rawKey;
        }
        return derefType(this.childNodeParser.createType(node.nameType, this.createSubContext(node, rawKey, context)));
    }

    protected getProperties(node: MappedTypeNode, keyListType: UnionType, context: Context): ObjectProperty[] {
        return uniqueTypeArray(keyListType.getFlattenedTypes(derefType))
            .filter((type): type is LiteralType => type instanceof LiteralType)
            .map((type) => [type, this.mapKey(node, type, context)])
            .filter((value): value is [LiteralType, LiteralType] => value[1] instanceof LiteralType)
            .reduce((result: ObjectProperty[], [key, mappedKey]: [LiteralType, LiteralType]) => {
                const propertyType = this.childNodeParser.createType(
                    node.type!,
                    this.createSubContext(node, key, context),
                );

                let newType = derefAnnotatedType(propertyType);
                let hasUndefined = false;
                if (newType instanceof UnionType) {
                    const { newType: newType_, numRemoved } = removeUndefined(newType);
                    hasUndefined = numRemoved > 0;
                    newType = newType_;
                }

                // A method stays available to `keyof` and `ReturnType`, and stays out of the object schema.
                if (isOmittedMethod(propertyType)) {
                    return result;
                }

                const objectProperty = new ObjectProperty(
                    mappedKey.getValue().toString(),
                    preserveAnnotation(propertyType, newType),
                    this.isMappedPropertyRequired(node, hasUndefined),
                );

                result.push(objectProperty);
                return result;
            }, []);
    }

    protected getValues(node: MappedTypeNode, keyListType: EnumType, context: Context): ObjectProperty[] {
        return keyListType
            .getValues()
            .filter((value): value is Exclude<EnumValue, null> => value !== null && value !== undefined)
            .map((value) => {
                const type = this.childNodeParser.createType(
                    node.type!,
                    this.createSubContext(node, new LiteralType(value), context),
                );

                if (isOmittedMethod(type)) {
                    return undefined;
                }

                return new ObjectProperty(value.toString(), type, this.isMappedPropertyRequired(node, false));
            })
            .filter((property): property is ObjectProperty => property !== undefined);
    }

    protected getAdditionalProperties(
        node: MappedTypeNode,
        keyListType: UnionType,
        context: Context,
    ): BaseType | boolean {
        if (isDeepLiteralUnion(keyListType)) {
            return this.additionalProperties;
        }

        const key = keyListType.getTypes().filter((type) => !(derefType(type) instanceof LiteralType))[0];

        return this.childNodeParser.createType(node.type!, this.createSubContext(node, key, context));
    }

    protected createSubContext(
        node: MappedTypeNode,
        key: LiteralType | StringType | NumberType,
        parentContext: Context,
    ): Context {
        const subContext = new Context(node);

        for (const parentParameter of parentContext.getParameters()) {
            subContext.pushParameter(parentParameter);
            subContext.pushArgument(parentContext.getArgument(parentParameter));
        }

        subContext.pushParameter(node.typeParameter.name.text);
        subContext.pushArgument(key);

        return subContext;
    }
}
