import * as ts from "typescript/ast";
import type { Checker, Symbol as TsSymbol } from "typescript/sync";
import { getDeclarations } from "./symbolDeclarations.js";

export interface JsDocTagInfo {
    /** The name of the tag, without the leading `@`. */
    name: string;

    /** The text after the tag name. An empty string if the tag has no text. */
    text: string;
}

const tagsCache = new WeakMap<TsSymbol, readonly JsDocTagInfo[]>();
const commentCache = new WeakMap<TsSymbol, string>();

/**
 * Returns the node that the JSDoc comments of a node are attached to if they are not attached to the node itself.
 * For example the comment of a variable is attached to the variable statement.
 */
function getNextJsDocCommentLocation(node: ts.Node): ts.Node | undefined {
    const parent = node.parent as ts.Node | undefined;

    switch (parent?.kind) {
        case ts.SyntaxKind.PropertyAssignment:
        case ts.SyntaxKind.ExportAssignment:
        case ts.SyntaxKind.PropertyDeclaration:
        case ts.SyntaxKind.VariableDeclaration:
        case ts.SyntaxKind.SatisfiesExpression:
        case ts.SyntaxKind.ReturnStatement:
        case ts.SyntaxKind.VariableStatement:
        case ts.SyntaxKind.ExpressionStatement:
            return parent;
        case ts.SyntaxKind.VariableDeclarationList:
            return (parent as ts.VariableDeclarationList).declarations[0] === node ? parent : undefined;
        default:
            return undefined;
    }
}

/**
 * Returns the JSDoc comments that document a declaration. Only the last comment in front of a declaration documents
 * it, but the other comments are returned as well.
 */
export function getJsDocComments(declaration: ts.Node): readonly ts.JSDoc[] {
    if (declaration.flags & ts.NodeFlags.JSDoc) {
        return [];
    }

    for (let current: ts.Node | undefined = declaration; current; current = getNextJsDocCommentLocation(current)) {
        if (current.jsDoc?.length) {
            return current.jsDoc;
        }
    }

    return [];
}

/**
 * Returns the JSDoc tags of a symbol, like `symbol.getJsDocTags()` of the TypeScript 6 API.
 *
 * The tags are read from the syntax tree and cached per symbol.
 */
export function getJsDocTags(symbol: TsSymbol): readonly JsDocTagInfo[] {
    let infos = tagsCache.get(symbol);

    if (!infos) {
        infos = readJsDocTags(symbol);
        tagsCache.set(symbol, infos);
    }

    return infos;
}

function readJsDocTags(symbol: TsSymbol): JsDocTagInfo[] {
    const infos: JsDocTagInfo[] = [];

    for (const declaration of new Set(getDeclarations(symbol))) {
        const tags: readonly ts.JSDocTag[] = getJsDocComments(declaration).at(-1)?.tags ?? [];

        // Comments containing @typedef or @callback are not associated with a particular declaration, unless they
        // also have @param or @return tags.
        const hasTypedef = tags.some(
            (tag) => tag.kind === ts.SyntaxKind.JSDocTypedefTag || tag.kind === ts.SyntaxKind.JSDocCallbackTag,
        );
        const hasParamOrReturn = tags.some(
            (tag) => tag.kind === ts.SyntaxKind.JSDocParameterTag || tag.kind === ts.SyntaxKind.JSDocReturnTag,
        );
        if (hasTypedef && !hasParamOrReturn) {
            continue;
        }

        for (const tag of tags) {
            infos.push({ name: tag.tagName.text, text: renderJsDocComment(tag.comment, "") });
        }
    }

    return infos;
}

/**
 * Checks whether one of the JSDoc comments of a symbol contains the given tag written with two `@` (`@@hidden`).
 *
 * TypeScript 6 parsed `@@tag` as an empty tag followed by the tag `tag`. TypeScript 7 leaves it in the text of the
 * comment or of the preceding tag.
 */
export function hasDoubleAtJsDocTag(symbol: TsSymbol, tagName: string): boolean {
    const pattern = new RegExp(`@@${tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`);

    return getDeclarations(symbol).some((declaration) =>
        getJsDocComments(declaration).some((jsDoc) => {
            const sourceFile = declaration.getSourceFile();
            return pattern.test(sourceFile.text.substring(jsDoc.pos, jsDoc.end));
        }),
    );
}

/**
 * Returns the documentation comment of a symbol, like `symbol.getDocumentationComment(checker)` of the TypeScript 6
 * API, with the texts of the display parts joined by spaces.
 *
 * Members of classes and interfaces without a comment inherit the comment of the member that they override.
 * The comments are read from the syntax tree and cached per symbol.
 */
export function getDocumentationComment(symbol: TsSymbol, checker: Checker): string {
    return getInheritedDocumentationComment(symbol, checker, new Set());
}

function getInheritedDocumentationComment(symbol: TsSymbol, checker: Checker, seen: Set<TsSymbol>): string {
    const cached = commentCache.get(symbol);
    if (cached !== undefined) {
        return cached;
    }

    if (seen.has(symbol)) {
        return "";
    }
    seen.add(symbol);

    const comment = getOwnDocumentationComment(symbol) || getBaseDocumentationComment(symbol, checker, seen);
    commentCache.set(symbol, comment);

    return comment;
}

function getOwnDocumentationComment(symbol: TsSymbol): string {
    const comments = new Set<string>();

    for (const declaration of new Set(getDeclarations(symbol))) {
        const comment = getDeclarationDocumentationComment(declaration);
        if (comment) {
            comments.add(comment);
        }
    }

    return [...comments].join("\n");
}

function getBaseDocumentationComment(symbol: TsSymbol, checker: Checker, seen: Set<TsSymbol>): string {
    for (const declaration of getDeclarations(symbol)) {
        if (
            !ts.isPropertySignatureDeclaration(declaration) &&
            !ts.isPropertyDeclaration(declaration) &&
            !ts.isMethodSignatureDeclaration(declaration) &&
            !ts.isMethodDeclaration(declaration)
        ) {
            continue;
        }

        const owner = declaration.parent;
        if (!ts.isInterfaceDeclaration(owner) && !ts.isClassDeclaration(owner)) {
            continue;
        }

        for (const heritageClause of owner.heritageClauses ?? []) {
            for (const baseNode of heritageClause.types) {
                const baseProperty = checker.getPropertyOfType(checker.getTypeAtLocation(baseNode), symbol.name);
                const comment = baseProperty && getInheritedDocumentationComment(baseProperty, checker, seen);

                if (comment) {
                    return comment;
                }
            }
        }
    }

    return "";
}

function getDeclarationDocumentationComment(declaration: ts.Node): string {
    if (ts.isParameterDeclaration(declaration)) {
        // Parameters are documented by the @param tags of their function.
        const tag = ts.getJSDocParameterTags(declaration)[0];
        return tag ? renderJsDocComment(tag.comment, " ").trimEnd() : "";
    }

    return renderJsDocComment(getJsDocComments(declaration).at(-1)?.comment, " ").trimEnd();
}

/**
 * Renders a JSDoc comment like the display parts of the TypeScript 6 API, joined by the given separator.
 */
function renderJsDocComment(comment: readonly ts.JSDocComment[] | undefined, separator: string): string {
    const parts: string[] = [];

    for (const node of comment ?? []) {
        if (node.kind === ts.SyntaxKind.JSDocText) {
            parts.push(node.text);
        } else {
            parts.push(...getLinkParts(node));
        }
    }

    return parts.join(separator);
}

function getLinkParts(link: ts.JSDocLink | ts.JSDocLinkCode | ts.JSDocLinkPlain): string[] {
    const prefix =
        link.kind === ts.SyntaxKind.JSDocLinkCode
            ? "linkcode"
            : link.kind === ts.SyntaxKind.JSDocLinkPlain
              ? "linkplain"
              : "link";
    const parts = [`{@${prefix} `];
    const text = link.text;

    if (!link.name) {
        if (text) {
            parts.push(text);
        }
    } else {
        const suffix = findLinkNameEnd(text);
        const name = link.name.getText() + text.slice(0, suffix);
        const rest = text.slice(suffix).replace(/^\| */, "");
        const separator = suffix === 0 || (text[suffix] === "|" && !name.endsWith(" ")) ? " " : "";
        parts.push(name + separator + rest);
    }

    parts.push("}");

    return parts;
}

function findLinkNameEnd(text: string): number {
    if (text.startsWith("://")) {
        const end = text.indexOf("|");
        return end === -1 ? text.length : end;
    }

    if (text.startsWith("()")) {
        return 2;
    }

    if (text.startsWith("<")) {
        let brackets = 0;
        for (let i = 0; i < text.length; i++) {
            if (text[i] === "<") brackets++;
            if (text[i] === ">") brackets--;
            if (brackets === 0) return i + 1;
        }
    }

    return 0;
}
