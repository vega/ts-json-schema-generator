import * as ts from "typescript/ast";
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
import { ObjectProperty, ObjectType } from "../Type/ObjectType.js";
import { StringType } from "../Type/StringType.js";
import { SymbolType } from "../Type/SymbolType.js";
import { TupleType } from "../Type/TupleType.js";
import { UnionType } from "../Type/UnionType.js";
import { derefAnnotatedType, derefType, isDeepLiteralUnion } from "../Utils/derefType.js";
import { getKey } from "../Utils/nodeKey.js";
import { preserveAnnotation } from "../Utils/preserveAnnotation.js";
import { removeUndefined } from "../Utils/removeUndefined.js";
import { uniqueTypeArray } from "../Utils/uniqueTypeArray.js";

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

    public supportsNode(node: ts.MappedTypeNode): boolean {
        return node.kind === ts.SyntaxKind.MappedType;
    }

    public createType(node: ts.MappedTypeNode, context: Context): BaseType {
        const distributedType = this.distributeOverUnion(node, context);
        if (distributedType) {
            return distributedType;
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
            return maybeUnionType instanceof NeverType ? new NeverType() : new ArrayType(maybeUnionType);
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
            const resultType = new ObjectType(id, [], [], type);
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
    protected distributeOverUnion(node: ts.MappedTypeNode, context: Context): BaseType | undefined {
        const parameterName = this.getHomomorphicParameterName(node, context);
        if (parameterName === undefined) {
            return undefined;
        }

        const argument = derefType(context.getArgument(parameterName));
        if (!(argument instanceof UnionType)) {
            return undefined;
        }

        return new UnionType(
            argument.getTypes().map((member) => {
                if (!isDistributable(derefType(member))) {
                    return member;
                }

                return this.createType(node, this.createMemberContext(context, parameterName, member));
            }),
        );
    }

    protected getHomomorphicParameterName(node: ts.MappedTypeNode, context: Context): string | undefined {
        const constraint = node.typeParameter.constraint;
        if (
            !constraint ||
            constraint.kind !== ts.SyntaxKind.TypeOperator ||
            (constraint as ts.TypeOperatorNode).operator !== ts.SyntaxKind.KeyOfKeyword
        ) {
            return undefined;
        }

        const operand = (constraint as ts.TypeOperatorNode).type;
        if (
            operand.kind !== ts.SyntaxKind.TypeReference ||
            (operand as ts.TypeReferenceNode).typeArguments?.length ||
            (operand as ts.TypeReferenceNode).typeName.kind !== ts.SyntaxKind.Identifier
        ) {
            return undefined;
        }

        const name = ((operand as ts.TypeReferenceNode).typeName as ts.Identifier).text;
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
    protected isMappedPropertyRequired(node: ts.MappedTypeNode, hasUndefinedInType: boolean): boolean {
        if (node.questionToken === undefined) {
            return !hasUndefinedInType;
        }
        if (node.questionToken.kind === ts.SyntaxKind.MinusToken) {
            return true; // -? removes optional → output property is always required
        }
        return false;
    }

    protected mapKey(node: ts.MappedTypeNode, rawKey: LiteralType, context: Context): BaseType {
        if (!node.nameType) {
            return rawKey;
        }
        return derefType(this.childNodeParser.createType(node.nameType, this.createSubContext(node, rawKey, context)));
    }

    protected getProperties(node: ts.MappedTypeNode, keyListType: UnionType, context: Context): ObjectProperty[] {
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

                const objectProperty = new ObjectProperty(
                    mappedKey.getValue().toString(),
                    preserveAnnotation(propertyType, newType),
                    this.isMappedPropertyRequired(node, hasUndefined),
                );

                result.push(objectProperty);
                return result;
            }, []);
    }

    protected getValues(node: ts.MappedTypeNode, keyListType: EnumType, context: Context): ObjectProperty[] {
        return keyListType
            .getValues()
            .filter((value: EnumValue) => value != null)
            .map((value: EnumValue) => {
                const type = this.childNodeParser.createType(
                    node.type!,
                    this.createSubContext(node, new LiteralType(value!), context),
                );

                return new ObjectProperty(value!.toString(), type, this.isMappedPropertyRequired(node, false));
            });
    }

    protected getAdditionalProperties(
        node: ts.MappedTypeNode,
        keyListType: UnionType,
        context: Context,
    ): BaseType | boolean {
        if (isDeepLiteralUnion(keyListType)) {
            return this.additionalProperties;
        }

        const key = keyListType.getTypes().filter((type) => !(derefType(type) instanceof LiteralType))[0];

        if (key) {
            return (
                this.childNodeParser.createType(node.type!, this.createSubContext(node, key, context)) ??
                this.additionalProperties
            );
        }

        return this.additionalProperties;
    }

    protected createSubContext(
        node: ts.MappedTypeNode,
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
