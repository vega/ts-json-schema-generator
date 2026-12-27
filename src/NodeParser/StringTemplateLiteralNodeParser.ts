import {
    SyntaxKind,
    type NoSubstitutionTemplateLiteral,
    type TemplateLiteralTypeNode,
    type TypeNode,
} from "typescript/ast";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { AnnotatedType } from "../Type/AnnotatedType.js";
import type { BaseType } from "../Type/BaseType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { NumberType } from "../Type/NumberType.js";
import { StringType } from "../Type/StringType.js";
import { UnionType } from "../Type/UnionType.js";
import { derefType } from "../Utils/derefType.js";
import { extractLiterals, tryExtractLiterals } from "../Utils/extractLiterals.js";
import { UnknownTypeError } from "../Error/Errors.js";

// TypeScript accepts decimal, hex, binary and octal spellings, and surrounding whitespace.
const NUMBER_PATTERN = String.raw`\s*[+-]?(?:0[xX][0-9a-fA-F]+|0[bB][01]+|0[oO][0-7]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*`;

export class StringTemplateLiteralNodeParser implements SubNodeParser {
    public constructor(protected childNodeParser: NodeParser) {}

    public supportsNode(node: NoSubstitutionTemplateLiteral | TemplateLiteralTypeNode): boolean {
        return node.kind === SyntaxKind.NoSubstitutionTemplateLiteral || node.kind === SyntaxKind.TemplateLiteralType;
    }
    public createType(node: NoSubstitutionTemplateLiteral | TemplateLiteralTypeNode, context: Context): BaseType {
        if (node.kind === SyntaxKind.NoSubstitutionTemplateLiteral) {
            return new LiteralType(node.text);
        }

        try {
            const prefix = node.head.text;
            const matrix: string[][] = [[prefix]].concat(
                node.templateSpans.map((span) => {
                    const suffix = span.literal.text;
                    const type = this.childNodeParser.createType(span.type, context);
                    return extractLiterals(type).map((value) => value + suffix);
                }),
            );

            const expandedLiterals = expand(matrix);

            const expandedTypes = expandedLiterals.map((literal) => new LiteralType(literal));

            if (expandedTypes.length === 1) {
                return expandedTypes[0];
            }

            return new UnionType(expandedTypes);
        } catch (error) {
            if (error instanceof UnknownTypeError) {
                const pattern = this.patternOf(node, context);
                return pattern ? new AnnotatedType(new StringType(), { pattern }, false) : new StringType();
            }

            throw error;
        }
    }

    private patternOf(node: TemplateLiteralTypeNode, context: Context): string | undefined {
        let body = escapeRegex(node.head.text);
        let constrained = node.head.text.length > 0;

        for (const span of node.templateSpans) {
            const piece = this.spanPattern(span.type, context);
            if (piece === undefined) {
                return undefined;
            }
            if (piece !== String.raw`[\s\S]*`) {
                constrained = true;
            }
            body += piece + escapeRegex(span.literal.text);
            if (span.literal.text.length > 0) {
                constrained = true;
            }
        }

        return constrained ? `^${body}$` : undefined;
    }

    private spanPattern(node: TypeNode, context: Context): string | undefined {
        const type = this.childNodeParser.createType(node, context);
        const literals = tryExtractLiterals(type);
        if (literals) {
            const escaped = literals.map(escapeRegex);
            return escaped.length === 1 ? escaped[0] : `(?:${escaped.join("|")})`;
        }

        const plain = derefType(type);
        if (plain instanceof StringType) {
            return String.raw`[\s\S]*`;
        }
        if (plain instanceof NumberType && node.kind === SyntaxKind.NumberKeyword) {
            return NUMBER_PATTERN;
        }
        return undefined;
    }
}

function expand(matrix: string[][]): string[] {
    if (matrix.length === 1) {
        return matrix[0];
    }
    const head = matrix[0];
    const nested = expand(matrix.slice(1));
    const combined = head.map((prefix) => nested.map((suffix) => prefix + suffix));
    return ([] as string[]).concat(...combined);
}

function escapeRegex(text: string): string {
    return text.replaceAll(/[\\^$.*+?()[\]{}|]/g, String.raw`\$&`);
}
