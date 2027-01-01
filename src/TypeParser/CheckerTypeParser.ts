import {
    isClassDeclaration,
    isEnumDeclaration,
    isIdentifier,
    isParameterDeclaration,
    isTypeNode,
    type Node,
} from "typescript/ast";
import {
    ElementFlags,
    SymbolFlags,
    TypeFlags,
    type Checker,
    type ObjectType as TsObjectType,
    type Signature,
    type Symbol as TsSymbol,
    type TupleTypeReference,
    type Type,
    type UnionType as TsUnionType,
} from "typescript/sync";
import type { FunctionOptions } from "../Config.js";
import { UnknownNodeError } from "../Error/Errors.js";
import { Context, type NodeParser } from "../NodeParser.js";
import { createIndexedAccessType } from "../NodeParser/IndexedAccessTypeNodeParser.js";
import { createIntersectionType } from "../NodeParser/IntersectionNodeParser.js";
import { createKeyofType } from "../NodeParser/TypeOperatorNodeParser.js";
import { createObjectFromEnum } from "../NodeParser/TypeofNodeParser.js";
import { AnnotatedType } from "../Type/AnnotatedType.js";
import { AnyType } from "../Type/AnyType.js";
import { ArrayType } from "../Type/ArrayType.js";
import type { BaseType } from "../Type/BaseType.js";
import { BooleanType } from "../Type/BooleanType.js";
import { ConstructorType } from "../Type/ConstructorType.js";
import { FunctionType } from "../Type/FunctionType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { NeverType } from "../Type/NeverType.js";
import { NullType } from "../Type/NullType.js";
import { NumberType } from "../Type/NumberType.js";
import { ObjectProperty, ObjectType } from "../Type/ObjectType.js";
import { OptionalType } from "../Type/OptionalType.js";
import { ReferenceType } from "../Type/ReferenceType.js";
import { RestType } from "../Type/RestType.js";
import { StringType } from "../Type/StringType.js";
import { SymbolType } from "../Type/SymbolType.js";
import { TupleType } from "../Type/TupleType.js";
import { UndefinedType } from "../Type/UndefinedType.js";
import { UnionType } from "../Type/UnionType.js";
import { isErroredUnknownType, UnknownType } from "../Type/UnknownType.js";
import { VoidType } from "../Type/VoidType.js";
import type { TypeParser } from "../TypeParser.js";
import { createTypeFromSymbol, getTypeDeclaration } from "../Utils/createTypeFromSymbol.js";
import { derefType } from "../Utils/derefType.js";
import { getKey } from "../Utils/nodeKey.js";
import { notNever } from "../Utils/notNever.js";
import { isSymbolKey } from "../Utils/isSymbolKey.js";
import { getValueDeclaration } from "../Utils/symbolDeclarations.js";
import { unwrapPreserved } from "../Utils/unwrapPreserved.js";

/**
 * Named types, such as interfaces, classes, type aliases and enums, are created from their declarations by the node
 * parser, so that they are the same types as when they are referenced in the source code. All other types are
 * created from their structure.
 */
/**
 * `createIndexedAccessType` throws for other index types, like an intersection from `T[K & keyof T]`. Those fall back
 * to the constraint instead.
 */
function isIndexType(type: BaseType): boolean {
    const index = derefType(type);
    return index instanceof UnionType
        ? index.getTypes().every(isIndexType)
        : index instanceof LiteralType || index instanceof StringType || index instanceof NumberType;
}

function isBoolean(type: Type): boolean {
    return !!(type.flags & TypeFlags.BooleanLiteral);
}

function nullable(type: Type): boolean {
    return !!(type.flags & TypeFlags.Nullable);
}

export class CheckerTypeParser implements TypeParser {
    protected circular = new Map<string, ReferenceType>();
    protected structureDepth = new Map<string, number>();

    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
        protected readonly additionalProperties: boolean = false,
        protected functions: FunctionOptions = "comment",
    ) {}

    public createType(type: Type, node: Node, context: Context): BaseType {
        const flags = type.flags;

        if (flags & TypeFlags.Any) {
            return new AnyType();
        } else if (flags & TypeFlags.Unknown) {
            return new UnknownType();
        } else if (flags & TypeFlags.String) {
            return new StringType();
        } else if (flags & (TypeFlags.Number | TypeFlags.BigInt | TypeFlags.BigIntLiteral)) {
            return new NumberType();
        } else if (flags & TypeFlags.Boolean) {
            return new BooleanType();
        } else if (flags & TypeFlags.EnumLike) {
            return this.createEnumType(type, node);
        } else if (type.isStringLiteralType() || type.isNumberLiteralType() || type.isBooleanLiteralType()) {
            return new LiteralType(type.value);
        } else if (flags & TypeFlags.ESSymbolLike) {
            return new SymbolType();
        } else if (flags & TypeFlags.Void) {
            return new VoidType();
        } else if (flags & TypeFlags.Undefined) {
            return new UndefinedType();
        } else if (flags & TypeFlags.Null) {
            return new NullType();
        } else if (flags & TypeFlags.Never) {
            return new NeverType();
        } else if (flags & TypeFlags.NonPrimitive) {
            return new ObjectType(`object-${getKey(node, context)}`, [], [], true, true);
        }

        const aliasSymbol = type.getAliasSymbol();
        if (aliasSymbol) {
            const aliasType = createTypeFromSymbol(this.childNodeParser, aliasSymbol, node, () =>
                type.getAliasTypeArguments().map((argument) => this.createType(argument, node, context)),
            );

            if (aliasType) {
                return aliasType;
            }
        }

        if (type.isTypeParameter()) {
            const name = type.getSymbol()?.name;
            const argument = (name !== undefined ? context.getArgument(name) : undefined) ?? new UnknownType(true);
            return context.preservesPromises() ? argument : unwrapPreserved(argument);
        } else if (type.isIndexType()) {
            const target = this.createType(type.getTarget(), node, context);
            if (!isErroredUnknownType(target)) {
                return createKeyofType(target);
            }
        } else if (type.isIndexedAccessType()) {
            const objectType = this.createType(type.getObjectType(), node, context);
            const indexType = this.createType(type.getIndexType(), node, context);
            if (!isErroredUnknownType(objectType) && isIndexType(indexType)) {
                return createIndexedAccessType(objectType, indexType, node);
            }
        } else if (type.isMappedType() && type.getConstraintType().flags & TypeFlags.Instantiable) {
            const symbol = type.getSymbol();
            const mappedType = this.createTypeFromDeclaration(type, symbol && getTypeDeclaration(symbol), context);
            if (mappedType) {
                return mappedType;
            }
        } else if (type.isConditionalType()) {
            const root = type.getRoot();
            const parameters = context.getParameters();
            const bound = root.outerTypeParameters.every((p) => {
                const name = p.getSymbol()?.name;
                return name !== undefined && parameters.includes(name);
            });
            const conditionalType = bound
                ? this.createTypeFromDeclaration(type, root.node.resolve(), context)
                : undefined;
            if (conditionalType) {
                return conditionalType;
            }
        }

        if (type.isObjectType()) {
            return this.createObjectType(type, node, context);
        } else if (type.isUnionType()) {
            return this.createUnionType(type, node, context);
        } else if (type.isIntersectionType()) {
            return createIntersectionType(type.getTypes().map((subType) => this.createType(subType, node, context)));
        } else if (flags & TypeFlags.StringLike) {
            // Template literal and string mapping types that are not resolved to literals.
            return new StringType();
        }

        const constraint = this.typeChecker.getBaseConstraintOfType(type);
        if (constraint && constraint !== type) {
            return this.createType(constraint, node, context);
        }

        return new UnknownType(true);
    }

    /**
     * Generic mapped and conditional types are created from their declaration, so that the node parsers resolve their
     * type parameters with the type arguments of the context. Instantiations of a declaration, like the return type of
     * a generic function, refer to other type parameters than the declaration does and are left out.
     */
    protected createTypeFromDeclaration(
        type: Type,
        declaration: Node | undefined,
        context: Context,
    ): BaseType | undefined {
        if (!declaration || !isTypeNode(declaration)) {
            return undefined;
        }

        if (this.typeChecker.getTypeFromTypeNode(declaration).id !== type.id) {
            return undefined;
        }

        const depthKey = `declaration-${declaration.getSourceFile().fileName}-${declaration.pos}`;
        const depth = this.structureDepth.get(depthKey) ?? 0;
        if (depth > 10) {
            return new AnyType();
        }
        this.structureDepth.set(depthKey, depth + 1);
        try {
            return this.childNodeParser.createType(declaration, context);
        } finally {
            this.structureDepth.set(depthKey, depth);
        }
    }

    protected createEnumType(type: Type, node: Node): BaseType {
        const symbol = type.getSymbol();
        // Not looked up by name, because a member can have the name of a type with a special meaning, like `Date`.
        const declaration = symbol && getTypeDeclaration(symbol);

        if (!declaration) {
            throw new UnknownNodeError(node);
        }

        return this.childNodeParser.createType(declaration, new Context(node));
    }

    protected createUnionType(type: TsUnionType, node: Node, context: Context): BaseType {
        // The members of enums and of aliased unions are part of the union itself. The origin of the union still
        // knows these enums and aliases, so that they can be referenced.
        const origin = type.getOrigin();
        const subTypes = origin?.isUnionType() ? origin.getTypes() : type.getTypes();
        const hasBoolean = subTypes.filter(isBoolean).length === 2;

        // Mirrors how TypeScript prints unions: `null` and `undefined` come last.
        const ordered = [
            ...subTypes.filter((subType) => !nullable(subType)),
            ...subTypes.filter((subType) => subType.flags & TypeFlags.Null),
            ...subTypes.filter((subType) => subType.flags & TypeFlags.Undefined),
        ];

        let seenBoolean = false;
        const types = ordered
            .flatMap((subType) => {
                if (hasBoolean && isBoolean(subType)) {
                    if (seenBoolean) {
                        return [];
                    }
                    seenBoolean = true;
                    return [new BooleanType()];
                }

                return [this.createType(subType, node, context)];
            })
            .filter(notNever);

        if (types.length === 1) {
            return types[0];
        } else if (types.length === 0) {
            return new NeverType();
        }

        return new UnionType(types);
    }

    protected createObjectType(type: TsObjectType, node: Node, context: Context): BaseType {
        if (type.isTupleType()) {
            return this.createTupleType(type, node, context);
        }

        const symbol = type.getSymbol();

        if (symbol && (type.isClassOrInterface() || type.isTypeReference())) {
            const namedType = createTypeFromSymbol(this.childNodeParser, symbol, node, () =>
                this.getTypeArguments(type).map((argument) => this.createType(argument, node, context)),
            );

            if (namedType) {
                return namedType;
            }
        }

        // `typeof Class` and `typeof Enum`
        if (symbol && symbol.flags & (SymbolFlags.Class | SymbolFlags.Enum)) {
            const valueDeclaration = getValueDeclaration(symbol);

            if (valueDeclaration && isEnumDeclaration(valueDeclaration)) {
                return createObjectFromEnum(this.childNodeParser, valueDeclaration, context);
            } else if (valueDeclaration && isClassDeclaration(valueDeclaration)) {
                return this.childNodeParser.createType(valueDeclaration, context);
            }
        }

        const id = `structure-${getKey(node, context)}-${type.id}`;
        const circular = this.circular.get(id);
        if (circular) {
            return circular;
        }

        // Each instantiation of a generic anonymous type is a new type, so a type that nests itself with growing type
        // arguments never hits `circular`. Like the TypeScript node builder, instantiations of the same declaration
        // are counted by symbol and cut off with `any` past a depth of 10.
        const depthKey = symbol ? `symbol-${symbol.id}` : `type-${type.id}`;
        const depth = this.structureDepth.get(depthKey) ?? 0;
        if (depth > 10) {
            return new AnyType();
        }

        const reference = new ReferenceType();
        reference.setId(id);
        reference.setName(id);
        this.circular.set(id, reference);
        this.structureDepth.set(depthKey, depth + 1);

        try {
            const result = this.createStructureType(type, id, node, context);
            reference.setType(result);
            return result;
        } finally {
            this.circular.delete(id);
            this.structureDepth.set(depthKey, depth);
        }
    }

    /**
     * Type arguments for the type parameters of enclosing declarations and for the `this` type are left out.
     */
    protected getTypeArguments(type: TsObjectType): readonly Type[] {
        if (!type.isTypeReference()) {
            return [];
        }

        const typeArguments = this.typeChecker.getTypeArguments(type);
        if (!typeArguments.length) {
            return typeArguments;
        }

        const target = type.getTarget();
        const typeParameterCount = target.getTypeParameters().length;
        const outerTypeParameterCount = target.getOuterTypeParameters().length;

        return typeArguments.slice(outerTypeParameterCount, typeParameterCount);
    }

    protected createTupleType(type: TupleTypeReference, node: Node, context: Context): BaseType {
        const target = type.getTarget();
        const elementTypes = this.typeChecker.getTypeArguments(type);

        return new TupleType(
            target.elementFlags.map((elementFlags, index) => {
                const label = target.labeledElementDeclarations?.[index]?.resolve()?.name;
                const title = label && isIdentifier(label) ? label.text : undefined;
                const elementType = this.createType(elementTypes[index], node, context);

                if (elementFlags & ElementFlags.Variable) {
                    // Variadic elements are already arrays or tuples.
                    const restType = elementFlags & ElementFlags.Rest ? new ArrayType(elementType) : elementType;
                    return new RestType(restType, title);
                }

                const annotated = title ? new AnnotatedType(elementType, { title }, false) : elementType;
                return elementFlags & ElementFlags.Optional ? new OptionalType(annotated) : annotated;
            }),
        );
    }

    protected createStructureType(type: TsObjectType, id: string, node: Node, context: Context): BaseType {
        const properties = this.typeChecker.getPropertiesOfType(type);
        const indexInfos = this.typeChecker.getIndexInfosOfType(type);

        if (!properties.length && !indexInfos.length) {
            const callSignatures = type.getCallSignatures();
            const constructSignatures = type.getConstructSignatures();

            if (callSignatures.length === 1 && !constructSignatures.length) {
                return this.createFunctionType(type, callSignatures[0], node, context);
            } else if (constructSignatures.length === 1 && !callSignatures.length) {
                return this.createConstructorType(type, constructSignatures[0], node, context);
            }
        }

        let hasRequiredNever = false;

        const objectProperties = properties
            .filter((property) => !isSymbolKey(property.escapedName))
            .map((property) => {
                return new ObjectProperty(
                    property.name,
                    this.createPropertyType(property, node, context),
                    !(property.flags & SymbolFlags.Optional),
                );
            })
            .filter((property) => {
                const propertyType = property.getType();
                if (property.isRequired() && propertyType instanceof NeverType) {
                    hasRequiredNever = true;
                }
                return !(propertyType instanceof NeverType);
            });

        if (hasRequiredNever) {
            return new NeverType();
        }

        const additionalProperties = indexInfos.length
            ? this.createType(indexInfos[0].valueType, node, context)
            : this.additionalProperties;

        const numericIndex = indexInfos.length === 1 && !!(indexInfos[0].keyType.flags & TypeFlags.Number);

        return new ObjectType(id, [], objectProperties, additionalProperties, false, numericIndex);
    }

    protected createPropertyType(property: TsSymbol, node: Node, context: Context): BaseType {
        const type = this.typeChecker.getNonMissingTypeOfSymbol(property);

        // Like in type literals, the type of a method is its return type.
        if (property.flags & SymbolFlags.Method) {
            const signature = type.getCallSignatures()[0];

            if (signature) {
                return this.createType(signature.getReturnType(), node, context);
            }
        }

        return this.createType(type, node, context);
    }

    protected createFunctionType(type: Type, signature: Signature, node: Node, context: Context): BaseType {
        if (this.functions === "hide") {
            return new NeverType();
        } else if (this.functions === "fail") {
            throw new UnknownNodeError(node);
        }

        return new FunctionType(
            undefined,
            this.createNamedArguments(signature, node, context),
            () => this.createType(signature.getReturnType(), node, context),
            this.typeChecker.typeToString(type),
        );
    }

    protected createConstructorType(type: Type, signature: Signature, node: Node, context: Context): BaseType {
        if (this.functions === "hide") {
            return new NeverType();
        } else if (this.functions === "fail") {
            throw new UnknownNodeError(node);
        }

        return new ConstructorType(
            undefined,
            this.createNamedArguments(signature, node, context),
            this.typeChecker.typeToString(type),
        );
    }

    protected createNamedArguments(signature: Signature, node: Node, context: Context): ObjectType | undefined {
        const parameters = signature.getParameters();

        if (parameters.length === 0) {
            return undefined;
        }

        return new ObjectType(
            `object-${getKey(node, context)}-${signature.id}`,
            [],
            parameters.map((parameter) => {
                const declaration = getValueDeclaration(parameter);
                const optional =
                    !!declaration &&
                    isParameterDeclaration(declaration) &&
                    (!!declaration.questionToken || !!declaration.initializer);

                return new ObjectProperty(
                    parameter.name,
                    this.createType(this.typeChecker.getTypeOfSymbol(parameter), node, context),
                    !optional,
                );
            }),
            false,
        );
    }
}
