import * as ts from "typescript/ast";
import { getLeadingCommentRanges } from "typescript/ast/scanner";
import type { Checker, Symbol as TsSymbol } from "typescript/sync";
import { getSymbolAtLocation } from "./checkerCache.js";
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
 * Returns the source text of a JSDoc comment, including the delimiters of the comment.
 *
 * The position of a JSDoc node is the position of the first comment in front of the documented node, so that the
 * text of the node itself can include other comments.
 */
export function getJsDocText(jsDoc: ts.JSDoc): string {
    const text = jsDoc.getSourceFile().text;
    const range = getLeadingCommentRanges(text, jsDoc.pos)?.find((comment) => comment.end === jsDoc.end);

    return text.substring(range?.pos ?? jsDoc.pos, jsDoc.end);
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
        const tags = ts.getJSDocTags(declaration);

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

        for (const node of ts.getJSDocCommentsAndTags(declaration)) {
            if (ts.isJSDoc(node)) {
                infos.push(...readDoubleAtTags(node));
            }
        }
    }

    return infos;
}

/**
 * Returns the tags of a JSDoc comment that are written with two `@` (`@@hidden`).
 *
 * TypeScript 6 parsed `@@tag` as an empty tag followed by the tag `tag`. TypeScript 7 leaves it in the text of the
 * comment or of the preceding tag.
 */
function readDoubleAtTags(jsDoc: ts.JSDoc): JsDocTagInfo[] {
    // Tags in code spans are not tags.
    const text = getJsDocText(jsDoc).replace(/`[^`\n]*`/g, "");

    return [...text.matchAll(/@@([\w-]+)([^\n]*)/g)].map((match) => ({
        name: match[1],
        text: match[2].replace(/\*\/$/, "").trim(),
    }));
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

    const comment = getOwnDocumentationComment(symbol, checker) || getBaseDocumentationComment(symbol, checker, seen);
    commentCache.set(symbol, comment);

    return comment;
}

function getOwnDocumentationComment(symbol: TsSymbol, checker: Checker): string {
    const comments = new Set<string>();

    for (const declaration of new Set(getDeclarations(symbol))) {
        // Parameters are documented by their own comments and by the @param tags of their function.
        for (const node of ts.getJSDocCommentsAndTags(declaration)) {
            const comment = renderJsDocComment(node.comment, " ", checker).trimEnd();
            if (comment) {
                comments.add(comment);
            }
        }
    }

    // TypeScript 6 separated the comments by a line break part.
    return [...comments].join(" \n ");
}

function getBaseDocumentationComment(symbol: TsSymbol, checker: Checker, seen: Set<TsSymbol>): string {
    for (const declaration of getDeclarations(symbol)) {
        let owner: ts.Node;

        if (ts.isParameterDeclaration(declaration) && ts.isConstructorDeclaration(declaration.parent)) {
            // Parameter properties are members of the class of the constructor.
            owner = declaration.parent.parent;
        } else if (
            ts.isPropertySignatureDeclaration(declaration) ||
            ts.isPropertyDeclaration(declaration) ||
            ts.isMethodSignatureDeclaration(declaration) ||
            ts.isMethodDeclaration(declaration)
        ) {
            owner = declaration.parent;
        } else {
            continue;
        }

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

/**
 * Renders a JSDoc comment like the display parts of the TypeScript 6 API, joined by the given separator.
 *
 * @param checker - Resolves the names of links. Without a type checker, all names are rendered like names that
 * cannot be resolved.
 */
function renderJsDocComment(
    comment: readonly ts.JSDocComment[] | undefined,
    separator: string,
    checker?: Checker,
): string {
    const parts: string[] = [];

    for (const node of comment ?? []) {
        if (node.kind === ts.SyntaxKind.JSDocText) {
            parts.push(node.text);
        } else {
            parts.push(...getLinkParts(node, checker));
        }
    }

    return parts.join(separator);
}

function getLinkParts(link: ts.JSDocLink | ts.JSDocLinkCode | ts.JSDocLinkPlain, checker?: Checker): string[] {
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

        if (checker && getSymbolAtLocation(checker, link.name)) {
            // The name and the text of a link to a declaration are separate parts.
            parts.push(name);
            if (rest) {
                parts.push(rest);
            }
        } else {
            const separator = suffix === 0 || (text[suffix] === "|" && !name.endsWith(" ")) ? " " : "";
            parts.push(name + separator + rest);
        }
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
