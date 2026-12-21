import type { Node } from "typescript/ast";
import type { BaseType } from "./Type/BaseType.js";
import type { ReferenceType } from "./Type/ReferenceType.js";

const objectKeys = new WeakMap<BaseType, string>();
let nextObjectKey = 0;

function getTypeKey(type: BaseType | undefined): string {
    if (type === undefined) {
        return "u";
    } else if (type.hasStructuralId()) {
        const id = type.getId();
        return `i${id.length}:${id}`;
    }

    let key = objectKeys.get(type);
    if (key === undefined) {
        key = `o${nextObjectKey++};`;
        objectKeys.set(type, key);
    }
    return key;
}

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
        this.cacheKey = null;
    }

    public setDefault(parameterName: string, argumentType: BaseType): void {
        this.defaultArgument.set(parameterName, argumentType);
        this.cacheKey = null;
    }

    /**
     * A key that is equal for two contexts with the same parameters, arguments and defaults, which is all of a context
     * that a node parsed in it can depend on. The reference is left out, so that a generic type with the same arguments is
     * created once for all its references. A type is keyed by its id only when `hasStructuralId` allows it. Every part
     * has its kind and its length as a prefix, so that no key can be read in two ways.
     */
    public getCacheKey(): string {
        if (this.cacheKey === null) {
            let key = "";
            for (const parameter of this.parameters) {
                key += `p${parameter.length}:${parameter}`;
            }
            for (const argument of this.arguments) {
                key += getTypeKey(argument);
            }
            for (const [parameter, type] of this.defaultArgument) {
                key += `d${parameter.length}:${parameter}${getTypeKey(type)}`;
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
