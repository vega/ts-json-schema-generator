import type { ConstructorTypeNode } from "typescript/ast";
import { BaseType } from "./BaseType.js";
import type { InferType } from "./InferType.js";
import type { ObjectType } from "./ObjectType.js";

export class ConstructorType extends BaseType {
    private comment: string | undefined;

    /**
     * @param namedArguments An inferred type for `new (...args: infer T)`, an object with the parameters otherwise.
     */
    constructor(
        node?: ConstructorTypeNode,
        protected namedArguments?: ObjectType | InferType,
        comment?: string,
    ) {
        super();

        this.comment = comment;

        if (node) {
            this.comment = `new (${node.parameters
                .map((p) => p.getFullText())
                .join(",")}) =>${node.type?.getFullText()}`;
        }
    }

    public getId(): string {
        return this.comment ? `constructor-${this.comment}` : "constructor";
    }

    public getComment(): string | undefined {
        return this.comment;
    }

    public getNamedArguments(): ObjectType | InferType | undefined {
        return this.namedArguments;
    }
}
