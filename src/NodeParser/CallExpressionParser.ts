import { SyntaxKind, type CallExpression } from "typescript/ast";
import type { Checker } from "typescript/sync";
import { ExpectationFailedError } from "../Error/Errors.js";
import type { NodeParser } from "../NodeParser.js";
import { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { TupleType } from "../Type/TupleType.js";
import { UnionType } from "../Type/UnionType.js";
import type { TypeParser } from "../TypeParser.js";

export class CallExpressionParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
        protected typeParser: TypeParser,
    ) {}

    public supportsNode(node: CallExpression): boolean {
        return node.kind === SyntaxKind.CallExpression;
    }
    public createType(node: CallExpression, context: Context): BaseType {
        const type = this.typeChecker.getTypeAtLocation(node);

        // FIXME: remove special case
        const firstTypeArgument = type.isTypeReference() ? this.typeChecker.getTypeArguments(type)[0] : undefined;
        if (firstTypeArgument?.isUnionType()) {
            return new TupleType([
                new UnionType(
                    firstTypeArgument.getTypes().map((t) => {
                        if (!t.isLiteralType()) {
                            return new LiteralType("");
                        }
                        // JSON has no bigint. Without this check, the `JSON.stringify` of `LiteralType.getId()`
                        // throws a `TypeError` for it when the union is created.
                        if (typeof t.value === "bigint") {
                            throw new ExpectationFailedError("BigInt literals are not supported", node);
                        }
                        return new LiteralType(t.value);
                    }),
                ),
            ]);
        }

        // For funtions like <T>(type: T) => T, there won't be any reference to the original
        // type. Using type checker to infer the actual return type without mapping the whole
        // function and back referencing its generic type based on parameter index is a better
        // approach.
        return this.typeParser.createType(type, node, this.createSubContext(node, context));
    }

    protected createSubContext(node: CallExpression, parentContext: Context): Context {
        const subContext = new Context(node);

        for (const arg of node.arguments) {
            const type = this.childNodeParser.createType(arg, parentContext);
            subContext.pushArgument(type);
        }
        return subContext;
    }
}
