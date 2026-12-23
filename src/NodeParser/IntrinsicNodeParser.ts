import { isTypeAliasDeclaration, SyntaxKind, type KeywordTypeNode } from "typescript/ast";
import { LogicError } from "../Error/Errors.js";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { AnyType } from "../Type/AnyType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { StringType } from "../Type/StringType.js";
import { UnionType } from "../Type/UnionType.js";
import { tryExtractLiterals } from "../Utils/extractLiterals.js";

export const intrinsicMethods: Record<string, ((v: string) => string) | undefined> = {
    Uppercase: (v) => v.toUpperCase(),
    Lowercase: (v) => v.toLowerCase(),
    Capitalize: (v) => v.charAt(0).toUpperCase() + v.slice(1),
    Uncapitalize: (v) => v.charAt(0).toLowerCase() + v.slice(1),
};

export class IntrinsicNodeParser implements SubNodeParser {
    public supportsNode(node: KeywordTypeNode): boolean {
        return node.kind === SyntaxKind.IntrinsicKeyword;
    }
    public createType(node: KeywordTypeNode, context: Context): BaseType {
        const methodName = getParentName(node);
        const argument = context.getArguments()[0];

        // `NoInfer<T>` only blocks inference, which a schema does not have.
        if (methodName === "NoInfer") {
            return argument;
        }

        // Default lib iterators use this intrinsic. Without `strictBuiltinIteratorReturn` it is `any`.
        if (methodName === "BuiltinIteratorReturn") {
            return new AnyType();
        }

        const method = intrinsicMethods[methodName];

        if (!method) {
            throw new LogicError(node, `Unknown intrinsic method: ${methodName}`);
        }

        const values = tryExtractLiterals(argument);

        // Like a template literal type, a string that is not a literal, such as `Uppercase<string>`, becomes a string
        // without a pattern.
        if (!values) {
            return new StringType();
        }

        const literals = values.map(method).map((literal) => new LiteralType(literal));
        if (literals.length === 1) {
            return literals[0];
        }
        return new UnionType(literals);
    }
}

function getParentName(node: KeywordTypeNode): string {
    const parent = node.parent;

    if (!isTypeAliasDeclaration(parent)) {
        throw new LogicError(node, "Only intrinsics part of a TypeAliasDeclaration are supported.");
    }

    return parent.name.text;
}
