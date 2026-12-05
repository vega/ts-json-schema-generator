import type * as ts from "typescript/ast";
import type { Checker } from "typescript/sync";
import { UnhandledError, UnknownNodeError } from "./Error/Errors.js";
import type { MutableParser } from "./MutableParser.js";
import type { Context } from "./NodeParser.js";
import type { SubNodeParser } from "./SubNodeParser.js";
import type { BaseType } from "./Type/BaseType.js";
import { ReferenceType } from "./Type/ReferenceType.js";

export class ChainNodeParser implements SubNodeParser, MutableParser {
    protected readonly typeCaches = new WeakMap<ts.Node, Map<string, BaseType>>();

    /**
     * The parsers of the nodes that were parsed before. The same node is parsed again for every context, for
     * example for every instantiation of a generic type, and asking every parser whether it supports a node is
     * not cheap.
     */
    protected nodeParserCache = new WeakMap<ts.Node, SubNodeParser>();

    public constructor(
        protected typeChecker: Checker,
        protected nodeParsers: SubNodeParser[],
    ) {}

    public addNodeParser(nodeParser: SubNodeParser): this {
        this.nodeParsers.push(nodeParser);
        this.nodeParserCache = new WeakMap();
        return this;
    }

    public supportsNode(node: ts.Node): boolean {
        return this.nodeParsers.some((nodeParser) => nodeParser.supportsNode(node));
    }

    public createType(node: ts.Node, context: Context, reference?: ReferenceType): BaseType {
        let typeCache = this.typeCaches.get(node);
        if (typeCache == null) {
            typeCache = new Map<string, BaseType>();
            this.typeCaches.set(node, typeCache);
        }
        const contextCacheKey = context.getCacheKey();
        let type = typeCache.get(contextCacheKey);

        if (!type) {
            try {
                type = this.getNodeParser(node).createType(node, context, reference);
            } catch (error) {
                throw UnhandledError.from("Unhandled error while creating Base Type.", node, error);
            }
            if (!(type instanceof ReferenceType)) {
                typeCache.set(contextCacheKey, type);
            }
        }

        if (!type) {
            throw new UnknownNodeError(node);
        }

        return type;
    }

    protected getNodeParser(node: ts.Node): SubNodeParser {
        const cached = this.nodeParserCache.get(node);
        if (cached) {
            return cached;
        }

        for (const nodeParser of this.nodeParsers) {
            if (nodeParser.supportsNode(node)) {
                this.nodeParserCache.set(node, nodeParser);
                return nodeParser;
            }
        }

        throw new UnknownNodeError(node);
    }
}
