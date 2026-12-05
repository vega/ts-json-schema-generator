import * as ts from "typescript/ast";
import { getLeadingCommentRanges } from "typescript/ast/scanner";
import { isRemoteNode, type Checker, type Symbol as TsSymbol } from "typescript/sync";
import { getSymbolAtLocation, getTypeAtLocation } from "./checkerCache.js";
import { symbolAtNode } from "./symbolAtNode.js";
import { getDeclarations } from "./symbolDeclarations.js";

export interface JsDocTagInfo {
    /** The name of the tag, without the leading `@`. */
    name: string;

    /** The text after the tag name. An empty string if the tag has no text. */
    text: string;
}

const tagsCache = new WeakMap<TsSymbol | ts.Node, readonly JsDocTagInfo[]>();
const commentCache = new WeakMap<TsSymbol | ts.Node, string>();
const memberNamesCache = new WeakMap<ts.Node, Map<string, number>>();

/**
 * Returns how often each name is declared by the members of an interface or type literal. No names are returned if
 * the name of a member is not known from the syntax tree.
 */
function getMemberNames(owner: ts.InterfaceDeclaration | ts.TypeLiteralNode): Map<string, number> {
    let names = memberNamesCache.get(owner);

    if (!names) {
        names = new Map();

        for (const member of owner.members) {
            const name = (member as ts.Node & { name?: ts.Node }).name;

            if (!name) {
                continue;
            } else if (!ts.isIdentifier(name) && !ts.isStringLiteral(name) && !ts.isNumericLiteral(name)) {
                names.clear();
                break;
            }

            names.set(name.text, (names.get(name.text) ?? 0) + 1);
        }

        memberNamesCache.set(owner, names);
    }

    return names;
}

/**
 * Checks whether it is known from the syntax tree that a node is the only declaration of its symbol.
 *
 * That is the case for most properties of interfaces and type literals. Their documentation can be read without
 * looking up their symbols, which is a request to the compiler for every property.
 */
function isOnlyDeclaration(node: ts.Node): node is ts.PropertySignatureDeclaration {
    if (!ts.isPropertySignatureDeclaration(node) || !isRemoteNode(node)) {
        return false;
    }

    const owner = node.parent;
    const name = node.name;

    if (!ts.isIdentifier(name) && !ts.isStringLiteral(name)) {
        return false;
    } else if (ts.isInterfaceDeclaration(owner)) {
        // An interface can have several declarations that declare the same property, and it can be merged with a
        // class. Other declarations with the same name, like variables and namespaces, do not declare properties.
        const owners = getDeclarations(symbolAtNode(owner)).filter(
            (declaration) => ts.isInterfaceDeclaration(declaration) || ts.isClassDeclaration(declaration),
        );
        if (owners.length !== 1) {
            return false;
        }
    } else if (!ts.isTypeLiteralNode(owner)) {
        return false;
    }

    return getMemberNames(owner).get(name.text) === 1;
}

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
 * Returns the JSDoc tags of the symbol that a node declares, like `symbol.getJsDocTags()` of the TypeScript 6 API.
 * Nodes that do not declare a symbol do not have tags.
 *
 * The tags are read from the syntax tree and cached.
 */
export function getJsDocTags(node: ts.Node): readonly JsDocTagInfo[] {
    let infos = tagsCache.get(node);

    if (!infos) {
        if (isOnlyDeclaration(node)) {
            infos = readJsDocTags([node]);
        } else {
            const symbol = symbolAtNode(node);
            infos = symbol ? getSymbolJsDocTags(symbol) : [];
        }

        tagsCache.set(node, infos);
    }

    return infos;
}

function getSymbolJsDocTags(symbol: TsSymbol): readonly JsDocTagInfo[] {
    let infos = tagsCache.get(symbol);

    if (!infos) {
        infos = readJsDocTags(getDeclarations(symbol));
        tagsCache.set(symbol, infos);
    }

    return infos;
}

function readJsDocTags(declarations: readonly ts.Node[]): JsDocTagInfo[] {
    const infos: JsDocTagInfo[] = [];

    for (const declaration of new Set(declarations)) {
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
 * Returns the documentation comment of the symbol that a node declares, like
 * `symbol.getDocumentationComment(checker)` of the TypeScript 6 API, with the texts of the display parts joined by
 * spaces. Returns `undefined` if the node does not declare a symbol.
 *
 * Members of classes and interfaces without a comment inherit the comment of the member that they override.
 * The comments are read from the syntax tree and cached.
 */
export function getDocumentationComment(node: ts.Node, checker: Checker): string | undefined {
    if (isOnlyDeclaration(node)) {
        const name = (node.name as ts.Identifier | ts.StringLiteral).text;
        return getInheritedDocumentationComment(node, [node], name, checker, new Set());
    }

    const symbol = symbolAtNode(node);

    return symbol && getSymbolDocumentationComment(symbol, checker, new Set());
}

function getSymbolDocumentationComment(symbol: TsSymbol, checker: Checker, seen: Set<TsSymbol | ts.Node>): string {
    return getInheritedDocumentationComment(symbol, getDeclarations(symbol), symbol.name, checker, seen);
}

/**
 * @param key - The symbol of the declarations, or the only declaration of a symbol that was not looked up.
 * @param name - The name of the symbol.
 */
function getInheritedDocumentationComment(
    key: TsSymbol | ts.Node,
    declarations: readonly ts.Node[],
    name: string,
    checker: Checker,
    seen: Set<TsSymbol | ts.Node>,
): string {
    const cached = commentCache.get(key);
    if (cached !== undefined) {
        return cached;
    }

    if (seen.has(key)) {
        return "";
    }
    seen.add(key);

    const comment =
        getOwnDocumentationComment(declarations, checker) ||
        getBaseDocumentationComment(declarations, name, checker, seen);
    commentCache.set(key, comment);

    return comment;
}

function getOwnDocumentationComment(declarations: readonly ts.Node[], checker: Checker): string {
    const comments = new Set<string>();

    for (const declaration of new Set(declarations)) {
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

function getBaseDocumentationComment(
    declarations: readonly ts.Node[],
    name: string,
    checker: Checker,
    seen: Set<TsSymbol | ts.Node>,
): string {
    for (const declaration of declarations) {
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
                const baseProperty = checker.getPropertyOfType(getTypeAtLocation(checker, baseNode), name);
                const comment = baseProperty && getSymbolDocumentationComment(baseProperty, checker, seen);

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
