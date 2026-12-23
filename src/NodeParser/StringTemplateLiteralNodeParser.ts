import { SyntaxKind, type NoSubstitutionTemplateLiteral, type TemplateLiteralTypeNode } from "typescript/ast";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { StringType } from "../Type/StringType.js";
import { UnionType } from "../Type/UnionType.js";
import { derefType } from "../Utils/derefType.js";
import { extractLiterals, tryExtractLiterals } from "../Utils/extractLiterals.js";
import { UnknownTypeError } from "../Error/Errors.js";

export class StringTemplateLiteralNodeParser implements SubNodeParser {
    public constructor(protected childNodeParser: NodeParser) {}

    public supportsNode(node: NoSubstitutionTemplateLiteral | TemplateLiteralTypeNode): boolean {
        return node.kind === SyntaxKind.NoSubstitutionTemplateLiteral || node.kind === SyntaxKind.TemplateLiteralType;
    }
    public createType(node: NoSubstitutionTemplateLiteral | TemplateLiteralTypeNode, context: Context): BaseType {
        if (node.kind === SyntaxKind.NoSubstitutionTemplateLiteral) {
            return new LiteralType(node.text);
        }

        const spanTypes = node.templateSpans.map((span) => this.childNodeParser.createType(span.type, context));
        try {
            const matrix: string[][] = [[node.head.text]].concat(
                node.templateSpans.map((span, i) =>
                    extractLiterals(spanTypes[i]).map((value) => value + span.literal.text),
                ),
            );

            const expandedLiterals = expand(matrix);

            const expandedTypes = expandedLiterals.map((literal) => new LiteralType(literal));

            if (expandedTypes.length === 1) {
                return expandedTypes[0];
            }

            return new UnionType(expandedTypes);
        } catch (error) {
            if (error instanceof UnknownTypeError) {
                return new StringType(false, getPattern(node, spanTypes));
            }

            throw error;
        }
    }
}

/**
 * Returns the pattern of a template literal type whose placeholders are literals or `string`, and nothing otherwise.
 */
function getPattern(node: TemplateLiteralTypeNode, spanTypes: BaseType[]): RegExp | undefined {
    let source = escapeRegExp(node.head.text);

    for (const [i, span] of node.templateSpans.entries()) {
        const literals = tryExtractLiterals(spanTypes[i]);
        const type = derefType(spanTypes[i]);

        if (literals) {
            source += `(?:${literals.map(escapeRegExp).join("|")})`;
        } else if (type instanceof StringType && !type.getPattern()) {
            source += String.raw`[\s\S]*`;
        } else {
            return undefined;
        }

        source += escapeRegExp(span.literal.text);
    }

    return new RegExp(`^${source}$`);
}

function escapeRegExp(text: string): string {
    return text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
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
