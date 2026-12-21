import type { Node } from "typescript/ast";
import type { BaseType } from "./Type/BaseType.js";
import type { ReferenceType } from "./Type/ReferenceType.js";
import { getNodeKey } from "./Utils/nodeKey.js";

export class Context {
    private cacheKey: string | null = null;
    private arguments: BaseType[] = [];
    private parameters: string[] = [];
    private reference?: Node;
    private defaultArgument = new Map<string, BaseType>();

    public constructor(reference?: Node) {
        this.reference = reference;
    }

    public pushArgument(argumentType: BaseType): void {
        this.arguments.push(argumentType);
        this.cacheKey = null;
    }

    public pushParameter(parameterName: string): void {
        this.parameters.push(parameterName);
    }

    public setDefault(parameterName: string, argumentType: BaseType): void {
        this.defaultArgument.set(parameterName, argumentType);
    }

    /**
     * A key that is equal for two contexts exactly when they have the same reference and the same argument ids. Every
     * part has its length as a prefix, so that no ids can be read in two ways.
     */
    public getCacheKey(): string {
        if (this.cacheKey === null) {
            let key = "n";
            if (this.reference) {
                const referenceKey = getNodeKey(this.reference);
                key = `${referenceKey.length}:${referenceKey}`;
            }
            for (const argument of this.arguments) {
                const id = argument?.getId();
                key += id === undefined ? "u" : `${id.length}:${id}`;
            }
            this.cacheKey = key;
        }
        return this.cacheKey;
    }

    public getArgument(parameterName: string): BaseType {
        const index: number = this.parameters.indexOf(parameterName);

        if (index < 0 || !this.arguments[index]) {
            const defaultArgument = this.defaultArgument.get(parameterName);
            if (defaultArgument !== undefined) {
                return defaultArgument;
            }
        }

        return this.arguments[index];
    }

    public getParameters(): readonly string[] {
        return this.parameters;
    }
    public getArguments(): readonly BaseType[] {
        return this.arguments;
    }

    public getReference(): Node | undefined {
        return this.reference;
    }
}

export interface NodeParser {
    createType(node: Node, context: Context, reference?: ReferenceType): BaseType;
}
