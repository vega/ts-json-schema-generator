import * as ts from "typescript/ast";
import { SymbolFlags, type Checker } from "typescript/sync";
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
import { getAliasedSymbol, getSymbolAtLocation } from "../Utils/checkerCache.js";
import { derefAnnotatedType, derefType } from "../Utils/derefType.js";
import { isNodeHidden } from "../Utils/isHidden.js";
import { isSymbolKey } from "../Utils/isSymbolKey.js";
import { getKey } from "../Utils/nodeKey.js";
import { preserveAnnotation } from "../Utils/preserveAnnotation.js";
import { getDeclarations } from "../Utils/symbolDeclarations.js";
import { getTypeByKey } from "../Utils/typeKeys.js";

type TypedPropertySignature = ts.PropertySignatureDeclaration & { type: ts.TypeNode };

interface ResolvedPropertyMember {
    member: TypedPropertySignature;
    context: Context;
}

function getPropertyNameText(name: ts.PropertyName, typeChecker: Checker): string | undefined {
    if (
        ts.isIdentifier(name) ||
        ts.isStringLiteral(name) ||
        ts.isNumericLiteral(name) ||
        ts.isNoSubstitutionTemplateLiteral(name)
    ) {
        return name.text;
    }

    if (ts.isComputedPropertyName(name)) {
        const symbol = getSymbolAtLocation(typeChecker, name);
        return symbol && !isSymbolKey(symbol.name) ? symbol.name : undefined;
    }

    return undefined;
}

function findMatchingProperty(
    members: readonly ts.TypeElement[],
    key: string,
    typeChecker: Checker,
): TypedPropertySignature | undefined {
    return members.find(
        (m): m is TypedPropertySignature =>
            ts.isPropertySignatureDeclaration(m) &&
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
    ) {}

    public supportsNode(node: ts.TypeNode): boolean {
        return node.kind === ts.SyntaxKind.IndexedAccessType;
    }

    private buildSubContext(
        refNode: ts.TypeReferenceNode | ts.ExpressionWithTypeArguments,
        typeParameters: ts.NodeArray<ts.TypeParameterDeclaration> | undefined,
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

    private findMemberInDeclarations(
        declarations: readonly ts.Declaration[],
        refNode: ts.TypeReferenceNode | ts.ExpressionWithTypeArguments,
        parentContext: Context,
        key: string,
        visited: Set<string>,
    ): ResolvedPropertyMember | undefined {
        const typeAlias = declarations.find(ts.isTypeAliasDeclaration);
        if (typeAlias) {
            if (isNodeHidden(typeAlias)) {
                return undefined;
            }
            const subContext = this.buildSubContext(refNode, typeAlias.typeParameters, parentContext);
            return this.findPropertyMember(typeAlias.type, subContext, key, visited);
        }

        const interfaceDeclarations = declarations.filter(
            (decl): decl is ts.InterfaceDeclaration => ts.isInterfaceDeclaration(decl) && !isNodeHidden(decl),
        );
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
                if (clause.token !== ts.SyntaxKind.ExtendsKeyword) {
                    continue;
                }
                for (const baseType of clause.types) {
                    const visitKey = `${getKey(baseType, subContext)}:${key}`;
                    if (visited.has(visitKey)) {
                        continue;
                    }
                    visited.add(visitKey);

                    let baseSymbol = getSymbolAtLocation(
                        this.typeChecker,
                        ts.isTypeReferenceNode(baseType) ? baseType.typeName : baseType.expression,
                    );
                    if (!baseSymbol) {
                        continue;
                    }
                    if (baseSymbol.flags & SymbolFlags.Alias) {
                        baseSymbol = getAliasedSymbol(this.typeChecker, baseSymbol);
                    }
                    if (baseSymbol.flags & SymbolFlags.TypeParameter) {
                        continue;
                    }

                    const inherited = this.findMemberInDeclarations(
                        getDeclarations(baseSymbol),
                        baseType,
                        subContext,
                        key,
                        visited,
                    );
                    if (inherited) {
                        return inherited;
                    }
                }
            }
        }

        return undefined;
    }

    private findPropertyMember(
        objectType: ts.TypeNode,
        context: Context,
        key: string,
        visited: Set<string>,
    ): ResolvedPropertyMember | undefined {
        const visitKey = `${getKey(objectType, context)}:${key}`;
        if (visited.has(visitKey)) {
            return undefined;
        }
        visited.add(visitKey);

        if (ts.isParenthesizedTypeNode(objectType)) {
            return this.findPropertyMember(objectType.type, context, key, visited);
        }

        if (ts.isTypeLiteralNode(objectType)) {
            const member = findMatchingProperty(objectType.members, key, this.typeChecker);
            return member ? { member, context } : undefined;
        }

        if (ts.isTypeReferenceNode(objectType)) {
            let symbol = getSymbolAtLocation(this.typeChecker, objectType.typeName);
            if (!symbol) {
                return undefined;
            }
            if (symbol.flags & SymbolFlags.Alias) {
                symbol = getAliasedSymbol(this.typeChecker, symbol);
            }
            if (symbol.flags & SymbolFlags.TypeParameter) {
                return undefined;
            }

            return this.findMemberInDeclarations(getDeclarations(symbol), objectType, context, key, visited);
        }

        if (ts.isIndexedAccessTypeNode(objectType)) {
            const innerIndex = derefType(this.childNodeParser.createType(objectType.indexType, context));
            if (!(innerIndex instanceof LiteralType)) {
                return undefined;
            }
            const innerKey = innerIndex.getValue();
            if (typeof innerKey !== "string" && typeof innerKey !== "number") {
                return undefined;
            }

            const innerMember = this.findPropertyMember(objectType.objectType, context, String(innerKey), visited);
            if (!innerMember || innerMember.member.postfixToken?.kind === ts.SyntaxKind.QuestionToken) {
                return undefined;
            }

            return this.findPropertyMember(innerMember.member.type, innerMember.context, key, visited);
        }

        return undefined;
    }

    private createIndexedType(objectType: ts.TypeNode, context: Context, indexType: BaseType): BaseType | undefined {
        let literalIndexes: LiteralType[];
        if (indexType instanceof LiteralType) {
            literalIndexes = [indexType];
        } else if (indexType instanceof UnionType) {
            const members = indexType.getTypes().map((t) => derefType(t));
            if (members.length === 0 || !members.every((t): t is LiteralType => t instanceof LiteralType)) {
                return undefined;
            }
            literalIndexes = members;
        } else {
            return undefined;
        }

        const resolvedTypes: BaseType[] = [];
        for (const literal of literalIndexes) {
            const rawKey = literal.getValue();
            if (typeof rawKey !== "string" && typeof rawKey !== "number") {
                return undefined;
            }

            const resolved = this.findPropertyMember(objectType, context, String(rawKey), new Set());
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

            if (resolved.member.postfixToken?.kind === ts.SyntaxKind.QuestionToken) {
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

    public createType(node: ts.IndexedAccessTypeNode, context: Context): BaseType {
        const indexType = derefType(this.childNodeParser.createType(node.indexType, context));
        const indexedType = this.createIndexedType(node.objectType, context, indexType);

        if (indexedType && !isErroredUnknownType(indexedType)) {
            return indexedType;
        }

        return createIndexedAccessType(this.childNodeParser.createType(node.objectType, context), indexType, node);
    }
}

export function createIndexedAccessType(object: BaseType, index: BaseType, node: ts.Node): BaseType {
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
