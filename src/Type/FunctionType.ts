import {
    SyntaxKind,
    type ArrowFunction,
    type FunctionDeclaration,
    type FunctionExpression,
    type FunctionTypeNode,
    type MethodDeclaration,
    type MethodSignatureDeclaration,
} from "typescript/ast";
import { BaseType } from "./BaseType.js";
import { InferType } from "./InferType.js";
import { ObjectType } from "./ObjectType.js";

export class FunctionType extends BaseType {
    private comment: string | undefined;
    private method = false;
    protected namedArguments?: ObjectType | InferType;
    protected returnType: BaseType | undefined;
    private resolveReturnType: (() => BaseType | undefined) | undefined;
    private resolveNamedArguments: (() => ObjectType | InferType | undefined) | undefined;

    /**
     * @param namedArguments An inferred type for `(...args: infer T)`, an object with the parameters otherwise.
     * @param returnType The return type, or a function that creates it. The schema never contains the
     * return type. It is only needed to match `ReturnType<T>` or `infer` against this function. Pass a
     * function so the return type is created only when it is needed. Creating it right away never ends
     * when it refers to a new instance of the generic type that holds this function
     * (for example, `wrap: () => Box<T[]>` inside `Box<T>`).
     */
    constructor(
        node?:
            | FunctionTypeNode
            | FunctionExpression
            | FunctionDeclaration
            | ArrowFunction
            | MethodSignatureDeclaration
            | MethodDeclaration,
        namedArguments?: ObjectType | InferType | (() => ObjectType | InferType | undefined),
        returnType?: BaseType | (() => BaseType | undefined),
        comment?: string,
    ) {
        super();

        this.comment = comment;

        if (typeof namedArguments === "function") {
            this.resolveNamedArguments = namedArguments;
        } else {
            this.namedArguments = namedArguments;
        }

        if (typeof returnType === "function") {
            this.resolveReturnType = returnType;
        } else {
            this.returnType = returnType;
        }

        if (node) {
            this.comment = `(${node.parameters.map((p) => p.getFullText()).join(",")}) =>${node.type?.getFullText()}`;
            this.method = node.kind === SyntaxKind.MethodDeclaration || node.kind === SyntaxKind.MethodSignature;
        }
    }

    public isMethod(): boolean {
        return this.method;
    }

    public markMethod(): void {
        this.method = true;
    }

    public getId(): string {
        // The cache and definition names key generic arguments by id. Every function used to share `function`, so
        // `Wrap<Client["connect"]>` and `Wrap<Client["port"]>` reused the first result.
        return this.comment ? `function-${this.comment}` : "function";
    }

    public getComment(): string | undefined {
        return this.comment;
    }

    public getNamedArguments(): ObjectType | InferType | undefined {
        if (this.resolveNamedArguments) {
            const resolve = this.resolveNamedArguments;
            this.resolveNamedArguments = undefined;
            this.namedArguments = resolve();
        }
        return this.namedArguments;
    }

    public getReturnType(): BaseType | undefined {
        if (this.resolveReturnType) {
            const resolve = this.resolveReturnType;
            this.resolveReturnType = undefined;
            this.returnType = resolve();
        }
        return this.returnType;
    }

    /**
     * Copies this function and maps argument and return types that are already known. A return type that has not
     * been created yet stays lazy, so a recursive return such as `() => Box<T[]>` is not created while unwrapping.
     */
    public mapKnownTypes(map: (type: BaseType) => BaseType): FunctionType {
        const namedArguments = this.resolveNamedArguments
            ? () => {
                  const resolved = this.resolveNamedArguments?.();
                  return resolved ? namedType(map(resolved)) : undefined;
              }
            : this.namedArguments
              ? namedType(map(this.namedArguments))
              : undefined;
        const returnType = this.resolveReturnType
            ? () => {
                  const resolved = this.resolveReturnType?.();
                  return resolved ? map(resolved) : undefined;
              }
            : this.returnType
              ? map(this.returnType)
              : undefined;
        const func = new FunctionType(undefined, namedArguments, returnType, this.comment);
        if (this.method) {
            func.markMethod();
        }
        return func;
    }
}

function namedType(type: BaseType): ObjectType | InferType {
    if (type instanceof ObjectType || type instanceof InferType) {
        return type;
    }
    throw new Error(`Unexpected function argument type "${type.getId()}"`);
}
