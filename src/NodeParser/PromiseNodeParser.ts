import {
    isClassDeclaration,
    isClassExpression,
    isExpressionWithTypeArguments,
    isHeritageClause,
    isInterfaceDeclaration,
    isTypeAliasDeclaration,
    isTypeReferenceNode,
    type ClassDeclaration,
    type HeritageClause,
    type HeritageClauseElement,
    type InterfaceDeclaration,
    type Node,
    type TypeAliasDeclaration,
} from "typescript/ast";
import type { Checker, Type } from "typescript/sync";
import type { TypeParser } from "../TypeParser.js";
import { ExpectationFailedError } from "../Error/Errors.js";
import { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { AliasType } from "../Type/AliasType.js";
import type { BaseType } from "../Type/BaseType.js";
import { DefinitionType } from "../Type/DefinitionType.js";
import { getTypeAtLocation } from "../Utils/checkerCache.js";
import { getKey } from "../Utils/nodeKey.js";

/**
 * Needs to be registered before 261, 260, 230, 262 node kinds
 */
export class PromiseNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected typeParser: TypeParser,
    ) {}

    /**
     * Checking for a promise takes several requests to the type checker, and the same nodes are checked for every
     * instantiation of a generic type.
     */
    protected awaitedTypes = new WeakMap<Node, Type | undefined>();

    public supportsNode(node: Node): boolean {
        if (
            // 261  interface PromiseInterface extends Promise<T>
            !isInterfaceDeclaration(node) &&
            // 260  class PromiseClass implements Promise<T>
            !isClassDeclaration(node) &&
            // 230  Promise<T>
            !isHeritageClauseElement(node) &&
            // 262  type PromiseAlias = Promise<T>;
            !isTypeAliasDeclaration(node)
        ) {
            return false;
        }

        return !!this.getAwaitedType(node);
    }

    protected getAwaitedType(node: Node): Type | undefined {
        if (!this.awaitedTypes.has(node)) {
            this.awaitedTypes.set(node, this.readAwaitedType(node));
        }

        return this.awaitedTypes.get(node);
    }

    protected readAwaitedType(node: Node): Type | undefined {
        const type = getTypeAtLocation(this.typeChecker, node);

        const awaitedType = this.typeChecker.getAwaitedType(type);

        // ignores non awaitable types
        if (!awaitedType) {
            return undefined;
        }

        // If the awaited type differs from the original type, the type extends promise
        // Awaited<Promise<T>> -> T (Promise<T> !== T)
        // Awaited<Y> -> Y (Y === Y)
        if (awaitedType === type) {
            return undefined;
        }

        // In types like: A<T> = T, type C = A<1>, C has the same type as A<1> and 1,
        // the awaitedType is NOT the same reference as the type, so a assignability
        // check is needed
        const isPromise =
            !this.typeChecker.isTypeAssignableTo(type, awaitedType) &&
            !this.typeChecker.isTypeAssignableTo(awaitedType, type);

        return isPromise ? awaitedType : undefined;
    }

    public createType(
        node: InterfaceDeclaration | ClassDeclaration | HeritageClauseElement | TypeAliasDeclaration,
        context: Context,
    ): BaseType {
        const awaitedType = this.getAwaitedType(node);

        if (!awaitedType) {
            throw new ExpectationFailedError("Could not find awaited type", node);
        }

        const baseNode = this.typeParser.createType(awaitedType, node, new Context(node));

        const name = this.getNodeName(node);

        // Nodes without name should just be their awaited type
        // export class extends Promise<T> {} -> T
        // export class A extends Promise<T> {} -> A (ref to T)
        if (!name) {
            return baseNode;
        }

        return new DefinitionType(name, new AliasType(`promise-${getKey(node, context)}`, baseNode));
    }

    private getNodeName(node: InterfaceDeclaration | ClassDeclaration | HeritageClauseElement | TypeAliasDeclaration) {
        const declaration = isHeritageClauseElement(node) ? node.parent.parent : node;

        if (
            isInterfaceDeclaration(declaration) ||
            isClassDeclaration(declaration) ||
            isClassExpression(declaration) ||
            isTypeAliasDeclaration(declaration)
        ) {
            return declaration.name?.getText();
        }

        return undefined;
    }
}

function isHeritageClauseElement(node: Node): node is HeritageClauseElement & { parent: HeritageClause } {
    return (
        (isExpressionWithTypeArguments(node) || isTypeReferenceNode(node)) &&
        !!node.parent &&
        isHeritageClause(node.parent)
    );
}
