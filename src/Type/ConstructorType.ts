import type * as ts from "typescript/ast";
import { BaseType } from "./BaseType.js";
import type { ObjectType } from "./ObjectType.js";

export class ConstructorType extends BaseType {
    private comment: string | undefined;

    constructor(
        node?: ts.ConstructorTypeNode,
        protected namedArguments?: ObjectType,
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
        return "constructor";
    }

    public getComment(): string | undefined {
        return this.comment;
    }

    public getNamedArguments(): ObjectType | undefined {
        return this.namedArguments;
    }
}
