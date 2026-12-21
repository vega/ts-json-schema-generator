import {
    isAsExpression,
    isNumericLiteral,
    isParenthesizedExpression,
    isStringLiteral,
    isStringLiteralLikeNode,
    isTypeAssertion,
    NodeFlags,
    SyntaxKind,
    type EnumDeclaration,
    type EnumMember,
    type Expression,
    type Node,
} from "typescript/ast";
import type { Checker } from "typescript/sync";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import type { EnumValue } from "../Type/EnumType.js";
import { EnumType } from "../Type/EnumType.js";
import { isNodeHidden } from "../Utils/isHidden.js";
import { getKey } from "../Utils/nodeKey.js";

export class EnumNodeParser implements SubNodeParser {
    public constructor(protected typeChecker: Checker) {}

    public supportsNode(node: EnumDeclaration | EnumMember): boolean {
        return node.kind === SyntaxKind.EnumDeclaration || node.kind === SyntaxKind.EnumMember;
    }
    public createType(node: EnumDeclaration | EnumMember, context: Context): BaseType {
        const members = node.kind === SyntaxKind.EnumDeclaration ? node.members : [node];
        const values: EnumValue[] = [];
        // The value the compiler gives the next member if it has no initializer: 0 for the first member of a declaration
        // and one more after a number. Unknown after a hidden member, which is not read.
        let autoValue: number | undefined = node.kind === SyntaxKind.EnumDeclaration ? 0 : undefined;

        for (const member of members) {
            if (isNodeHidden(member)) {
                autoValue = undefined;
                continue;
            }

            const constantValue = this.getConstantValue(member, autoValue);
            autoValue = typeof constantValue === "number" ? constantValue + 1 : undefined;
            values.push(constantValue ?? this.getMemberValue(member, values.length));
        }

        return new EnumType(`enum-${getKey(node, context)}`, values);
    }

    /**
     * Reads the value from the syntax tree where the compiler would only read a literal or count, and asks it otherwise.
     */
    protected getConstantValue(member: EnumMember, autoValue: number | undefined): string | number | undefined {
        const initializer = member.initializer;
        if (initializer && isStringLiteralLikeNode(initializer)) {
            return initializer.text;
        } else if (initializer && isNumericLiteral(initializer)) {
            // The text is the number in decimal, e.g. "16" for `0x10`.
            return Number(initializer.text);
        } else if (!initializer && autoValue !== undefined && !(member.parent.flags & NodeFlags.Ambient)) {
            // The compiler only counts the members of an ambient enum if it is const, so those ask it.
            return autoValue;
        }

        return this.typeChecker.getConstantValue(member);
    }

    /**
     * The value of a member without a constant value.
     */
    protected getMemberValue(member: EnumMember, index: number): EnumValue {
        const initializer: Expression | undefined = member.initializer;
        if (!initializer) {
            return index;
        } else {
            return this.parseInitializer(initializer);
        }
    }
    protected parseInitializer(initializer: Node): EnumValue {
        if (initializer.kind === SyntaxKind.TrueKeyword) {
            return true;
        } else if (initializer.kind === SyntaxKind.FalseKeyword) {
            return false;
        } else if (initializer.kind === SyntaxKind.NullKeyword) {
            return null;
        } else if (isStringLiteral(initializer)) {
            return initializer.text;
        } else if (
            isParenthesizedExpression(initializer) ||
            isAsExpression(initializer) ||
            isTypeAssertion(initializer)
        ) {
            return this.parseInitializer(initializer.expression);
        } else {
            return initializer.getText();
        }
    }
}
