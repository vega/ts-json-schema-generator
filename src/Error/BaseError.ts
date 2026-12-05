import type * as ts from "typescript/ast";
import {
    DiagnosticCategory,
    flattenDiagnosticMessage,
    formatDiagnostics,
    formatDiagnosticsWithColorAndContext,
    type Diagnostic,
} from "typescript/sync";

export type PartialDiagnostic = Omit<Partial<Diagnostic>, "text" | "category"> & {
    /** The error message. */
    messageText: string;

    /** If we should populate `fileName`, `pos`, `end` and the source positions with this node information */
    node?: ts.Node;

    /** @default Error */
    category?: DiagnosticCategory;
};

/**
 * Base error for ts-json-schema-generator
 */
export abstract class BaseError extends Error {
    readonly diagnostic: Diagnostic;

    constructor(diagnostic: PartialDiagnostic) {
        const created = BaseError.createDiagnostic(diagnostic);
        super(flattenDiagnosticMessage(created, "\n"));
        this.diagnostic = created;
    }

    static createDiagnostic({ node, messageText, ...diagnostic }: PartialDiagnostic): Diagnostic {
        return {
            category: DiagnosticCategory.Error,
            code: 0,
            pos: 0,
            end: 0,
            // Differentiates from errors from the TypeScript compiler
            // error TSJ - 100: message
            source: "TSJ - ",
            text: messageText,
            // sourceless nodes cannot be referenced in the diagnostic
            ...(node && BaseError.getNodeLocation(node)),
            ...diagnostic,
        };
    }

    /**
     * Returns the diagnostic location of a node, or `undefined` if the node is not part of a real source file.
     */
    private static getNodeLocation(
        node: ts.Node,
    ): Pick<Diagnostic, "fileName" | "pos" | "end" | "startPosition" | "endPosition" | "sourceLines"> | undefined {
        if (node.pos === -1) {
            return undefined;
        }

        try {
            const sourceFile = node.getSourceFile();
            const pos = node.getStart(sourceFile);
            const end = node.getEnd();
            const startPosition = sourceFile.getLineAndCharacterOfPosition(pos);
            const endPosition = sourceFile.getLineAndCharacterOfPosition(end);
            const lines = sourceFile.text.split(/\r?\n/);
            const sourceLines = lines
                .slice(startPosition.line, endPosition.line + 1)
                .map((text, index) => ({ line: startPosition.line + index, text }));

            return {
                fileName: sourceFile.fileName,
                pos,
                end,
                startPosition,
                endPosition,
                // Only the first and the last two lines of long nodes are printed.
                sourceLines:
                    sourceLines.length > 4 ? [...sourceLines.slice(0, 2), ...sourceLines.slice(-2)] : sourceLines,
            };
        } catch {
            return undefined;
        }
    }

    format(isTTY = process.env.TTY || process.stdout.isTTY): string {
        const formatter = isTTY ? formatDiagnosticsWithColorAndContext : formatDiagnostics;
        const host = {
            getCanonicalFileName: (fileName: string) => fileName,
            getCurrentDirectory: () => "",
            getNewLine: () => "\n",
        };

        // The formatters only print related diagnostics with colors, and only if they have a location. Print the
        // others as well, so that for example the reasons for a failed type check are not lost.
        const related = this.diagnostic.relatedInformation ?? [];
        const unprinted = isTTY
            ? related.filter((diagnostic) => !diagnostic.fileName || !diagnostic.startPosition)
            : related;

        return formatter([this.diagnostic], host) + formatter(unprinted, host);
    }
}
