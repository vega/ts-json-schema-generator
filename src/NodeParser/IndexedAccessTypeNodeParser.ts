import * as ts from "typescript/ast";
import type { Checker } from "typescript/sync";
import { LogicError } from "../Error/Errors.js";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { NeverType } from "../Type/NeverType.js";
import { NumberType } from "../Type/NumberType.js";
import { ReferenceType } from "../Type/ReferenceType.js";
import { StringType } from "../Type/StringType.js";
import { TupleType } from "../Type/TupleType.js";
import { UnionType } from "../Type/UnionType.js";
import { isErroredUnknownType } from "../Type/UnknownType.js";
import { derefType } from "../Utils/derefType.js";
import { getDeclarations } from "../Utils/symbolDeclarations.js";
import { getTypeByKey } from "../Utils/typeKeys.js";
import { getSymbolAtLocation } from "../Utils/checkerCache.js";
import { getReferenceSource } from "../CircularReferenceNodeParser.js";
import { ObjectProperty, ObjectType } from "../Type/ObjectType.js";
import { isNodeHidden } from "../Utils/isHidden.js";

export class IndexedAccessTypeNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
    ) {}

    public supportsNode(node: ts.TypeNode): boolean {
        return node.kind === ts.SyntaxKind.IndexedAccessType;
    }

    private createIndexedType(objectType: ts.TypeNode, context: Context, indexType: BaseType): BaseType | undefined {
        if (ts.isTypeReferenceNode(objectType) && indexType instanceof LiteralType) {
            const declaration = getDeclarations(getSymbolAtLocation(this.typeChecker, objectType.typeName))[0];

            if (!declaration || !ts.isTypeAliasDeclaration(declaration) || !ts.isTypeLiteralNode(declaration.type)) {
                return undefined;
            }

            const member = declaration.type.members.find(
                (m): m is ts.PropertySignatureDeclaration & { type: ts.TypeNode } =>
                    ts.isPropertySignatureDeclaration(m) &&
                    Boolean(m.type) &&
                    ts.isIdentifier(m.name) &&
                    m.name.text === indexType.getValue(),
            );

            return member && this.childNodeParser.createType(member.type, context);
        }

        return undefined;
    }

    /**
     * The properties of a type are only known once it is created, so an indexed access into a type that is still being
     * created, like `Pick<User, "id">` in a member of `User`, creates the accessed members on their own.
     */
    private createUnresolvedIndexedType(reference: ReferenceType, indexType: BaseType): BaseType | undefined {
        const source = getReferenceSource(reference);
        const keys = indexType instanceof UnionType ? indexType.getTypes() : [indexType];

        if (!source || !keys.every((key) => key instanceof LiteralType)) {
            return undefined;
        }

        const types: BaseType[] = [];
        for (const key of keys) {
            const type = this.createMemberType(source.node, source.context, key);
            if (!type) {
                return undefined;
            }
            types.push(type);
        }

        return types.length === 1 ? types[0] : new UnionType(types);
    }

    private createMemberType(node: ts.Node, context: Context, key: LiteralType): BaseType | undefined {
        if (ts.isTypeAliasDeclaration(node)) {
            return this.createMemberType(node.type, context, key);
        } else if (!ts.isInterfaceDeclaration(node) && !ts.isClassDeclaration(node) && !ts.isTypeLiteralNode(node)) {
            return undefined;
        }

        const name = String(key.getValue());
        const member = (node.members as readonly ts.Node[]).find(
            (m): m is (ts.PropertySignatureDeclaration | ts.PropertyDeclaration) & { type: ts.TypeNode } =>
                (ts.isPropertySignatureDeclaration(m) || ts.isPropertyDeclaration(m)) &&
                Boolean(m.type) &&
                (ts.isIdentifier(m.name) || ts.isStringLiteral(m.name) || ts.isNumericLiteral(m.name)) &&
                m.name.text === name,
        );

        if (member && isNodeHidden(member)) {
            return undefined;
        }

        const properties = member
            ? [
                  new ObjectProperty(
                      name,
                      this.childNodeParser.createType(member.type, context),
                      member.postfixToken?.kind !== ts.SyntaxKind.QuestionToken,
                  ),
              ]
            : [];
        const baseTypes =
            member || ts.isTypeLiteralNode(node)
                ? []
                : (node.heritageClauses ?? []).flatMap((clause) =>
                      clause.types.map((type) => this.childNodeParser.createType(type, context)),
                  );

        return getTypeByKey(new ObjectType(`indexed-member-${name}`, baseTypes, properties, false), key);
    }

    public createType(node: ts.IndexedAccessTypeNode, context: Context): BaseType {
        const indexType = derefType(this.childNodeParser.createType(node.indexType, context));
        const indexedType = this.createIndexedType(node.objectType, context, indexType);

        if (indexedType && !isErroredUnknownType(indexedType)) {
            return indexedType;
        }

        const objectType = this.childNodeParser.createType(node.objectType, context);
        const unresolvedType = derefType(objectType);
        if (unresolvedType instanceof ReferenceType) {
            const memberType = this.createUnresolvedIndexedType(unresolvedType, indexType);
            if (memberType) {
                return memberType;
            }
        }

        return createIndexedAccessType(objectType, indexType, node);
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
