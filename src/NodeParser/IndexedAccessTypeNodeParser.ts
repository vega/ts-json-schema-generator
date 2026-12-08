import {
    isComputedPropertyName,
    isIdentifier,
    isIndexedAccessTypeNode,
    isInterfaceDeclaration,
    isNumericLiteral,
    isParenthesizedTypeNode,
    isPropertySignatureDeclaration,
    isStringLiteral,
    isTypeAliasDeclaration,
    isTypeLiteralNode,
    isTypeReferenceNode,
    SyntaxKind,
    type ExpressionWithTypeArguments,
    type IndexedAccessTypeNode,
    type InterfaceDeclaration,
    type Node,
    type NodeArray,
    type PropertyName,
    type PropertySignatureDeclaration,
    type TypeElement,
    type TypeNode,
    type TypeParameterDeclaration,
    type TypeReferenceNode,
} from "typescript/ast";
import { SymbolFlags, type Checker, type Symbol as TsSymbol } from "typescript/sync";
import { LogicError } from "../Error/Errors.js";
import { Context, type NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { NeverType } from "../Type/NeverType.js";
import { NumberType } from "../Type/NumberType.js";
import { ReferenceType } from "../Type/ReferenceType.js";
import { StringType } from "../Type/StringType.js";
import { TupleType } from "../Type/TupleType.js";
import { UndefinedType } from "../Type/UndefinedType.js";
import { UnionType } from "../Type/UnionType.js";
import { isErroredUnknownType } from "../Type/UnknownType.js";
import type { TypeParser } from "../TypeParser.js";
import { getAliasedSymbol, getSymbolAtLocation, getTypeAtLocation } from "../Utils/checkerCache.js";
import { derefAnnotatedType, derefType } from "../Utils/derefType.js";
import { isNodeHidden } from "../Utils/isHidden.js";
import { isSymbolKey } from "../Utils/isSymbolKey.js";
import { getKey } from "../Utils/nodeKey.js";
import { preserveAnnotation } from "../Utils/preserveAnnotation.js";
import { getTypeByKey, hasTypeKey } from "../Utils/typeKeys.js";

type TypedPropertySignature = PropertySignatureDeclaration & { type: TypeNode };

interface ResolvedPropertyMember {
    member: TypedPropertySignature;
    context: Context;
}

function getPropertyNameText(name: PropertyName, typeChecker: Checker): string | undefined {
    if (isIdentifier(name) || isStringLiteral(name) || isNumericLiteral(name)) {
        return name.text;
    }

    if (isComputedPropertyName(name)) {
        const symbol = getSymbolAtLocation(typeChecker, name);
        return symbol && !isSymbolKey(symbol.name) ? symbol.name : undefined;
    }

    return undefined;
}

function getLiteralKey(type: BaseType): string | undefined {
    if (!(type instanceof LiteralType)) {
        return undefined;
    }
    const value = type.getValue();
    return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
}

function findMatchingProperty(
    members: readonly TypeElement[],
    key: string,
    typeChecker: Checker,
): TypedPropertySignature | undefined {
    return members.find(
        (m): m is TypedPropertySignature =>
            isPropertySignatureDeclaration(m) &&
            Boolean(m.type) &&
            !isNodeHidden(m) &&
            getPropertyNameText(m.name, typeChecker) === key,
    );
}

export class IndexedAccessTypeNodeParser implements SubNodeParser {
    private activeMembers = new Set<string>();

    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
        protected typeParser?: TypeParser,
    ) {}

    public supportsNode(node: TypeNode): boolean {
        return node.kind === SyntaxKind.IndexedAccessType;
    }

    private resolveSymbol(refNode: TypeReferenceNode | ExpressionWithTypeArguments): TsSymbol | undefined {
        let symbol = getSymbolAtLocation(
            this.typeChecker,
            isTypeReferenceNode(refNode) ? refNode.typeName : refNode.expression,
        );
        if (!symbol) {
            return undefined;
        }
        if (symbol.flags & SymbolFlags.Alias) {
            symbol = getAliasedSymbol(this.typeChecker, symbol);
        }
        if (symbol.flags & SymbolFlags.TypeParameter) {
            return undefined;
        }
        return symbol;
    }

    private buildSubContext(
        refNode: TypeReferenceNode | ExpressionWithTypeArguments,
        typeParameters: NodeArray<TypeParameterDeclaration> | undefined,
        parentContext: Context,
    ): Context {
        const subContext = new Context(refNode);

        if (refNode.typeArguments?.length) {
            for (const typeArg of refNode.typeArguments) {
                subContext.pushArgument(this.childNodeParser.createType(typeArg, parentContext));
            }
        }

        if (typeParameters?.length) {
            for (const typeParam of typeParameters) {
                const name = typeParam.name.text;
                subContext.pushParameter(name);

                if (typeParam.defaultType) {
                    subContext.setDefault(name, this.childNodeParser.createType(typeParam.defaultType, subContext));
                }
            }
        }

        return subContext;
    }

    private findMemberInSymbol(
        symbol: TsSymbol,
        refNode: TypeReferenceNode | ExpressionWithTypeArguments,
        parentContext: Context,
        key: string,
        visited: Set<string>,
    ): ResolvedPropertyMember | undefined {
        const aliasHandle = symbol.declarations.find((decl) => decl.kind === SyntaxKind.TypeAliasDeclaration);
        if (aliasHandle) {
            const typeAlias = aliasHandle.resolve();
            if (!typeAlias || !isTypeAliasDeclaration(typeAlias) || isNodeHidden(typeAlias)) {
                return undefined;
            }
            const subContext = this.buildSubContext(refNode, typeAlias.typeParameters, parentContext);
            return this.findPropertyMember(typeAlias.type, subContext, key, visited);
        }

        const interfaceDeclarations: InterfaceDeclaration[] = [];
        for (const handle of symbol.declarations) {
            if (handle.kind === SyntaxKind.InterfaceDeclaration) {
                const decl = handle.resolve();
                if (decl && isInterfaceDeclaration(decl) && !isNodeHidden(decl)) {
                    interfaceDeclarations.push(decl);
                }
            }
        }
        if (interfaceDeclarations.length === 0) {
            return undefined;
        }

        const typeParameters = interfaceDeclarations.find((decl) => decl.typeParameters?.length)?.typeParameters;
        const subContext = this.buildSubContext(refNode, typeParameters, parentContext);

        for (const decl of interfaceDeclarations) {
            const member = findMatchingProperty(decl.members, key, this.typeChecker);
            if (member) {
                return { member, context: subContext };
            }
        }

        for (const decl of interfaceDeclarations) {
            if (!decl.heritageClauses) {
                continue;
            }
            for (const clause of decl.heritageClauses) {
                for (const baseType of clause.types) {
                    const visitKey = `${getKey(baseType, subContext)}:${key}`;
                    if (visited.has(visitKey)) {
                        continue;
                    }
                    visited.add(visitKey);

                    const baseSymbol = this.resolveSymbol(baseType);
                    if (!baseSymbol) {
                        continue;
                    }

                    const inherited = this.findMemberInSymbol(baseSymbol, baseType, subContext, key, visited);
                    if (inherited) {
                        return inherited;
                    }
                }
            }
        }

        return undefined;
    }

    private findPropertyMember(
        objectType: TypeNode,
        context: Context,
        key: string,
        visited: Set<string>,
    ): ResolvedPropertyMember | undefined {
        const visitKey = `${getKey(objectType, context)}:${key}`;
        if (visited.has(visitKey)) {
            return undefined;
        }
        visited.add(visitKey);

        if (isParenthesizedTypeNode(objectType)) {
            return this.findPropertyMember(objectType.type, context, key, visited);
        }

        if (isTypeLiteralNode(objectType)) {
            const member = findMatchingProperty(objectType.members, key, this.typeChecker);
            return member ? { member, context } : undefined;
        }

        if (isTypeReferenceNode(objectType)) {
            const symbol = this.resolveSymbol(objectType);
            return symbol ? this.findMemberInSymbol(symbol, objectType, context, key, visited) : undefined;
        }

        if (isIndexedAccessTypeNode(objectType)) {
            const innerIndex = derefType(this.childNodeParser.createType(objectType.indexType, context));
            const innerKey = getLiteralKey(innerIndex);
            if (innerKey === undefined) {
                return undefined;
            }

            const innerMember = this.findPropertyMember(objectType.objectType, context, innerKey, visited);
            if (!innerMember || innerMember.member.postfixToken?.kind === SyntaxKind.QuestionToken) {
                return undefined;
            }

            return this.findPropertyMember(innerMember.member.type, innerMember.context, key, visited);
        }

        return undefined;
    }

    private createIndexedType(objectType: TypeNode, context: Context, indexType: BaseType): BaseType | undefined {
        const indexTypes = indexType instanceof UnionType ? indexType.getTypes().map(derefType) : [indexType];
        const keys: string[] = [];
        for (const member of indexTypes) {
            const key = getLiteralKey(member);
            if (key === undefined) {
                return undefined;
            }
            keys.push(key);
        }

        const resolvedTypes: BaseType[] = [];
        for (const key of keys) {
            const resolved = this.findPropertyMember(objectType, context, key, new Set());
            if (!resolved) {
                return undefined;
            }

            const memberKey = getKey(resolved.member, resolved.context);
            if (this.activeMembers.has(memberKey)) {
                return undefined;
            }

            this.activeMembers.add(memberKey);
            let propertyType: BaseType;
            try {
                propertyType = this.childNodeParser.createType(resolved.member.type, resolved.context);
            } finally {
                this.activeMembers.delete(memberKey);
            }

            if (isErroredUnknownType(propertyType)) {
                return undefined;
            }

            if (resolved.member.postfixToken?.kind === SyntaxKind.QuestionToken) {
                let optionalType = derefAnnotatedType(propertyType);
                if (optionalType instanceof UnionType) {
                    if (!optionalType.getTypes().some((subType) => subType instanceof UndefinedType)) {
                        optionalType = new UnionType([...optionalType.getTypes(), new UndefinedType()]);
                    }
                } else {
                    optionalType = new UnionType([optionalType, new UndefinedType()]);
                }
                propertyType = preserveAnnotation(propertyType, optionalType);
            }

            resolvedTypes.push(propertyType);
        }

        return resolvedTypes.length === 1 ? resolvedTypes[0] : new UnionType(resolvedTypes);
    }

    public createType(node: IndexedAccessTypeNode, context: Context): BaseType {
        const indexType = derefType(this.childNodeParser.createType(node.indexType, context));
        const indexedType = this.createIndexedType(node.objectType, context, indexType);

        if (indexedType && !isErroredUnknownType(indexedType)) {
            return indexedType;
        }

        const objectType = this.childNodeParser.createType(node.objectType, context);

        return (
            this.createMethodType(node, objectType, indexType, context) ??
            createIndexedAccessType(objectType, indexType, node)
        );
    }

    /**
     * Methods of interfaces and classes are left out of the object types, because they are not part of the schema.
     * The type checker still knows them, so that `ReturnType<Foo["method"]>` can be resolved. It is only asked when
     * the key is not a property, which keeps the requests to the compiler low.
     */
    private createMethodType(
        node: IndexedAccessTypeNode,
        objectType: BaseType,
        indexType: BaseType,
        context: Context,
    ): BaseType | undefined {
        if (!this.typeParser || !(indexType instanceof LiteralType) || typeof indexType.getValue() !== "string") {
            return undefined;
        }

        if (hasTypeKey(objectType, indexType.getValue())) {
            return undefined;
        }

        const type = getTypeAtLocation(this.typeChecker, node);

        // An overloaded method has no single signature to create a function type from.
        return type.isObjectType() && type.getCallSignatures().length === 1
            ? this.typeParser.createType(type, node, context)
            : undefined;
    }
}

export function createIndexedAccessType(object: BaseType, index: BaseType, node: Node): BaseType {
    const objectType = derefType(object);
    const indexType = derefType(index);
    if (objectType instanceof NeverType || indexType instanceof NeverType) {
        return new NeverType();
    }

    const indexTypes = indexType instanceof UnionType ? indexType.getTypes() : [indexType];
    const propertyTypes = indexTypes.map((type) => {
        if (!(type instanceof LiteralType || type instanceof StringType || type instanceof NumberType)) {
            throw new LogicError(
                node,
                `Unexpected type "${type.getId()}" (expected "LiteralType.js" or "StringType.js" or "NumberType.js")`,
            );
        }

        const propertyType = getTypeByKey(objectType, type);
        if (!propertyType) {
            if (type instanceof NumberType && objectType instanceof TupleType) {
                return new UnionType(objectType.getTypes());
            }

            if (type instanceof LiteralType) {
                if (objectType instanceof ReferenceType) {
                    return objectType;
                }

                // When the indexed property does not exist (e.g. constrained generics with
                // narrower instantiations), treat it as never so optional properties are dropped
                // instead of throwing.
                return new NeverType();
            }

            throw new LogicError(node, `No additional properties in type "${objectType.getId()}"`);
        }

        return propertyType;
    });
    return propertyTypes.length === 1 ? propertyTypes[0] : new UnionType(propertyTypes);
}
