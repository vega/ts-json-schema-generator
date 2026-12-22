import {
    isIdentifier,
    isPropertySignatureDeclaration,
    isTypeAliasDeclaration,
    isTypeLiteralNode,
    isTypeReferenceNode,
    SyntaxKind,
    type IndexedAccessTypeNode,
    type Node,
    type PropertySignatureDeclaration,
    type TypeNode,
} from "typescript/ast";
import type { Checker } from "typescript/sync";
import { LogicError } from "../Error/Errors.js";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { IntersectionType } from "../Type/IntersectionType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { NeverType } from "../Type/NeverType.js";
import { NumberType } from "../Type/NumberType.js";
import { ObjectType } from "../Type/ObjectType.js";
import { ReferenceType } from "../Type/ReferenceType.js";
import { StringType } from "../Type/StringType.js";
import { TupleType } from "../Type/TupleType.js";
import { UnionType } from "../Type/UnionType.js";
import { isErroredUnknownType, UnknownType } from "../Type/UnknownType.js";
import { derefType } from "../Utils/derefType.js";
import { getDeclarations } from "../Utils/symbolDeclarations.js";
import { getTypeByKey, hasTypeKey } from "../Utils/typeKeys.js";
import { getSymbolAtLocation, getTypeAtLocation } from "../Utils/checkerCache.js";
import type { TypeParser } from "../TypeParser.js";

export class IndexedAccessTypeNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
        protected typeParser?: TypeParser,
    ) {}

    public supportsNode(node: TypeNode): boolean {
        return node.kind === SyntaxKind.IndexedAccessType;
    }

    private createIndexedType(objectType: TypeNode, context: Context, indexType: BaseType): BaseType | undefined {
        if (isTypeReferenceNode(objectType) && indexType instanceof LiteralType) {
            const declaration = getDeclarations(getSymbolAtLocation(this.typeChecker, objectType.typeName))[0];

            if (!declaration || !isTypeAliasDeclaration(declaration) || !isTypeLiteralNode(declaration.type)) {
                return undefined;
            }

            const member = declaration.type.members.find(
                (m): m is PropertySignatureDeclaration & { type: TypeNode } =>
                    isPropertySignatureDeclaration(m) &&
                    Boolean(m.type) &&
                    isIdentifier(m.name) &&
                    m.name.text === indexType.getValue(),
            );

            return member && this.childNodeParser.createType(member.type, context);
        }

        return undefined;
    }

    public createType(node: IndexedAccessTypeNode, context: Context): BaseType {
        const indexType = derefType(this.childNodeParser.createType(node.indexType, context));
        const indexedType = this.createIndexedType(node.objectType, context, indexType);

        if (indexedType && !isErroredUnknownType(indexedType)) {
            return indexedType;
        }

        const objectType = this.childNodeParser.createType(node.objectType, context);

        return (
            this.createCheckerType(node, objectType, indexType, context) ??
            createIndexedAccessType(objectType, indexType, node)
        );
    }

    /**
     * The checker can resolve missing keys on constrained type parameters and methods omitted from object schemas.
     * This also handles `ReturnType<Foo["method"]>`. Only query the checker when
     * the key is missing to limit compiler requests.
     */
    private createCheckerType(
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

        // An optional key on the constraint need not exist on the type argument.
        // Missing keys yield unknown, even when the constraint is more specific.
        if (type.isIndexedAccessType()) {
            const target = derefType(objectType);
            if (target instanceof ObjectType || target instanceof IntersectionType) {
                return getTypeByKey(target, indexType) ?? new UnknownType();
            }
            // getTypeByKey skips missing union members, but unknown absorbs a union.
            if (target instanceof UnionType && target.getTypes().some((member) => !getTypeByKey(member, indexType))) {
                return new UnknownType();
            }
        }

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
