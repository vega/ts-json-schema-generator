import {
    isAsExpression,
    isParenthesizedExpression,
    isStringLiteral,
    isTypeAssertion,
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
        const members = node.kind === SyntaxKind.EnumDeclaration ? node.members.slice() : [node];

        return new EnumType(
            `enum-${getKey(node, context)}`,
            members
                .filter((member: EnumMember) => !isNodeHidden(member))
                .map((member, index) => this.getMemberValue(member, index)),
        );
    }

    protected getMemberValue(member: EnumMember, index: number): EnumValue {
        const constantValue = this.typeChecker.getConstantValue(member);
        if (constantValue !== undefined) {
            return constantValue;
        }

        const initializer: Expression | undefined = member.initializer;
        if (!initializer) {
            return index;
        } else if (initializer.kind === SyntaxKind.NoSubstitutionTemplateLiteral) {
            return member.name.getText();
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
