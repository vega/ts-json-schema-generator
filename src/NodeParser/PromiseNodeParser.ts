import {
    isClassDeclaration,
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
    type SourceFile,
    type TypeAliasDeclaration,
} from "typescript/ast";
import type { Checker, Type } from "typescript/sync";
import type { TypeParser } from "../TypeParser.js";
import { ExpectationFailedError } from "../Error/Errors.js";
import { Context, type NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { AliasType } from "../Type/AliasType.js";
import type { BaseType } from "../Type/BaseType.js";
import { DefinitionType } from "../Type/DefinitionType.js";
import { callAll, canBatch, getTypeAtLocation, getTypesAtLocation } from "../Utils/checkerCache.js";
import { getKey } from "../Utils/nodeKey.js";

/**
 * Needs to be registered before 261, 260, 230, 262 node kinds
 */
export class PromiseNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected typeParser: TypeParser,
        protected structureParser: NodeParser,
        protected interfaceParser: NodeParser,
        protected heritageParser: NodeParser,
        protected typeAliasParser: NodeParser,
    ) {}

    /**
     * Checking for a promise takes several requests to the type checker, and the same nodes are checked for every
     * instantiation of a generic type.
     */
    protected awaitedTypes = new WeakMap<Node, Type | undefined>();

    /**
     * Answers of `getAwaitedType` for nodes that were checked ahead, before they were asked about.
     */
    private readAhead = new WeakMap<Node, Type | undefined>();
    private fileAsks = new WeakMap<SourceFile, number>();

    public supportsNode(node: Node): boolean {
        return isPromiseCandidate(node) && !!this.getAwaitedType(node);
    }

    protected getAwaitedType(node: Node): Type | undefined {
        if (!this.awaitedTypes.has(node)) {
            // Without batching, checking ahead would cost a round trip for every node.
            if (canBatch(this.typeChecker) && !this.readAhead.has(node)) {
                this.checkAhead(node);
            }
            this.awaitedTypes.set(node, this.readAwaitedType(node));
        }

        return this.awaitedTypes.get(node);
    }

    /**
     * The generator asks about most declarations of a file that it asks about at all, so they are checked together:
     * one request for their types and one batch for their awaited types. A file is checked once the asks so far would
     * have paid for it, like in `jsDocTags.ts`. The two round trips of one node take as long as checking about ten
     * declarations ahead, or two without the time in the compiler process, and a declaration has about 800 characters.
     * So a file asked about once is only checked if it is small, `lib.es5.d.ts` after 55 asks and `lib.dom.d.ts` after
     * 600.
     */
    private checkAhead(node: Node): void {
        const file = node.getSourceFile();
        const asks = (this.fileAsks.get(file) ?? 0) + 1;
        this.fileAsks.set(file, asks);

        if (asks * charactersPerAsk < file.end) {
            return;
        }

        const nodes = [
            node,
            ...getTopLevelCandidates(file).filter(
                (other) => other !== node && !this.awaitedTypes.has(other) && !this.readAhead.has(other),
            ),
        ];
        if (nodes.length === 1) {
            return;
        }

        const types = getTypesAtLocation(this.typeChecker, nodes);
        const awaitedTypes = callAll(
            this.typeChecker,
            this.typeChecker.getAwaitedType,
            types.map((type) => [type]),
        );
        nodes.forEach((other, index) => this.readAhead.set(other, awaitedTypes[index]));
    }

    protected readAwaitedType(node: Node): Type | undefined {
        const type = getTypeAtLocation(this.typeChecker, node);

        const awaitedType = this.readAhead.has(node) ? this.readAhead.get(node) : this.typeChecker.getAwaitedType(type);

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

        return isPromise && !isDeferred(type, awaitedType) ? awaitedType : undefined;
    }

    public createType(
        node: InterfaceDeclaration | ClassDeclaration | HeritageClauseElement | TypeAliasDeclaration,
        context: Context,
    ): BaseType {
        if (context.preservesPromises()) {
            if (isTypeAliasDeclaration(node)) {
                return this.typeAliasParser.createType(node, context);
            }
            if (isInterfaceDeclaration(node) || isClassDeclaration(node)) {
                return this.interfaceParser.createType(node, context);
            }
            // The chain would select this parser again for the same heritage node.
            return this.heritageParser.createType(node, context);
        }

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

    /**
     * A heritage element has no name of its own. It is only parsed when the declaration around it is not a promise,
     * and then that declaration already has a definition with its name.
     */
    private getNodeName(node: InterfaceDeclaration | ClassDeclaration | HeritageClauseElement | TypeAliasDeclaration) {
        if (isInterfaceDeclaration(node) || isClassDeclaration(node) || isTypeAliasDeclaration(node)) {
            return node.name?.getText();
        }

        return undefined;
    }
}

const charactersPerAsk = 4000;

function isPromiseCandidate(node: Node): boolean {
    return (
        // 261  interface PromiseInterface extends Promise<T>
        isInterfaceDeclaration(node) ||
        // 260  class PromiseClass implements Promise<T>
        isClassDeclaration(node) ||
        // 230  Promise<T>
        isHeritageClauseElement(node) ||
        // 262  type PromiseAlias = Promise<T>;
        isTypeAliasDeclaration(node)
    );
}

/**
 * The checker cannot await a generic type before it is instantiated, and answers with `Awaited<type>`, or with
 * `Awaited<member>` for such members of a union. For some of them, like `T[("a" | "b") & keyof T]`, it cannot relate
 * the answer to the type in either direction. Such a type is not known to be a promise, so its declaration is parsed as
 * it is. Its awaited type would lose the type arguments, and `Awaited<type>` would parse the same declaration again
 * without end.
 */
function isDeferred(type: Type, awaitedType: Type): boolean {
    const awaitedMembers = awaitedType.isUnionType() ? awaitedType.getTypes() : [awaitedType];
    let members: readonly Type[] | undefined;

    return awaitedMembers.some((awaitedMember) =>
        awaitedMember.getAliasTypeArguments().some((argument) => {
            members ??= type.isUnionType() ? type.getTypes() : [type];
            return members.includes(argument);
        }),
    );
}

function getTopLevelCandidates(file: SourceFile): Node[] {
    return file.statements
        .flatMap((statement): Node[] =>
            isInterfaceDeclaration(statement) || isClassDeclaration(statement)
                ? [statement, ...(statement.heritageClauses ?? []).flatMap((clause) => clause.types)]
                : [statement],
        )
        .filter(isPromiseCandidate);
}

function isHeritageClauseElement(node: Node): node is HeritageClauseElement & { parent: HeritageClause } {
    return (
        (isExpressionWithTypeArguments(node) || isTypeReferenceNode(node)) &&
        !!node.parent &&
        isHeritageClause(node.parent)
    );
}
