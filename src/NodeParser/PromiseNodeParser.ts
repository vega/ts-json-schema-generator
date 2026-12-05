import * as ts from "typescript/ast";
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
import { symbolAtNode } from "../Utils/symbolAtNode.js";
import { getDeclarations } from "../Utils/symbolDeclarations.js";

/**
 * Needs to be registered before 261, 260, 230, 262 node kinds
 */
export class PromiseNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected typeParser: TypeParser,
    ) {}

    /**
     * The awaited types of the nodes that are promises, and `undefined` for all other nodes that were checked.
     *
     * Whether a node is a promise only depends on the node. The check needs several requests to the type checker and
     * the same nodes are checked for every instantiation of a generic type, so the results are cached.
     */
    protected awaitedTypes = new WeakMap<ts.Node, Type | undefined>();

    public supportsNode(node: ts.Node): boolean {
        if (
            // 261  interface PromiseInterface extends Promise<T>
            !ts.isInterfaceDeclaration(node) &&
            // 260  class PromiseClass implements Promise<T>
            !ts.isClassDeclaration(node) &&
            // 230  Promise<T>
            !isHeritageClauseElement(node) &&
            // 262  type PromiseAlias = Promise<T>;
            !ts.isTypeAliasDeclaration(node)
        ) {
            return false;
        }

        return !!this.getAwaitedType(node);
    }

    /**
     * Returns the awaited type of a node if the node is a promise.
     */
    protected getAwaitedType(node: ts.Node): Type | undefined {
        if (!this.awaitedTypes.has(node)) {
            this.awaitedTypes.set(node, this.readAwaitedType(node));
        }

        return this.awaitedTypes.get(node);
    }

    protected readAwaitedType(node: ts.Node): Type | undefined {
        if (this.isNotThenable(node)) {
            return undefined;
        }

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

    /**
     * Checks whether it is known from the syntax tree that an interface or class is not a promise: None of its
     * declarations extends another type or declares a `then` member. This avoids two requests to the type checker
     * for most interfaces.
     */
    protected isNotThenable(node: ts.Node): boolean {
        if (!ts.isInterfaceDeclaration(node) && !ts.isClassDeclaration(node)) {
            return false;
        }

        const declarations = getDeclarations(symbolAtNode(node));

        return (
            declarations.length > 0 &&
            declarations.every(
                (declaration) =>
                    (ts.isInterfaceDeclaration(declaration) || ts.isClassDeclaration(declaration)) &&
                    !declaration.heritageClauses?.length &&
                    declaration.members.every((member: ts.Node & { name?: ts.Node }) => {
                        const name = member.name;
                        return !name || ((ts.isIdentifier(name) || ts.isStringLiteral(name)) && name.text !== "then");
                    }),
            )
        );
    }

    public createType(
        node: ts.InterfaceDeclaration | ts.ClassDeclaration | ts.HeritageClauseElement | ts.TypeAliasDeclaration,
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

    private getNodeName(
        node: ts.InterfaceDeclaration | ts.ClassDeclaration | ts.HeritageClauseElement | ts.TypeAliasDeclaration,
    ) {
        if (isHeritageClauseElement(node)) {
            return (node.parent.parent as ts.InterfaceDeclaration | ts.ClassDeclaration).name?.getText();
        }

        return (node as ts.InterfaceDeclaration | ts.ClassDeclaration | ts.TypeAliasDeclaration).name?.getText();
    }
}

/**
 * Checks whether the node is a type of a heritage clause, like `Promise<T>` in `interface A extends Promise<T>`.
 */
function isHeritageClauseElement(node: ts.Node): node is ts.HeritageClauseElement & { parent: ts.HeritageClause } {
    return (
        (ts.isExpressionWithTypeArguments(node) || ts.isTypeReferenceNode(node)) &&
        !!node.parent &&
        ts.isHeritageClause(node.parent)
    );
}
