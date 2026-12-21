import {
    getJSDocCommentsAndTags,
    getJSDocTags,
    isClassDeclaration,
    isConstructorDeclaration,
    isIdentifier,
    isInterfaceDeclaration,
    isJSDoc,
    isJSDocAugmentsTag,
    isJSDocCallbackTag,
    isJSDocImplementsTag,
    isJSDocParameterTag,
    isJSDocPropertyTag,
    isJSDocSatisfiesTag,
    isJSDocSeeTag,
    isJSDocTemplateTag,
    isJSDocThrowsTag,
    isJSDocTypedefTag,
    isJSDocTypeTag,
    isMethodDeclaration,
    isMethodSignatureDeclaration,
    isNumericLiteral,
    isParameterDeclaration,
    isPropertyDeclaration,
    isPropertySignatureDeclaration,
    isStringLiteral,
    isTypeLiteralNode,
    SyntaxKind,
    type Identifier,
    type InterfaceDeclaration,
    type JSDoc,
    type JSDocComment,
    type JSDocLink,
    type JSDocLinkCode,
    type JSDocLinkPlain,
    type JSDocTag,
    type Node,
    type PropertySignatureDeclaration,
    type StringLiteral,
    type TypeLiteralNode,
} from "typescript/ast";
import { getLeadingCommentRanges } from "typescript/ast/scanner";
import { isRemoteNode, type Checker, type Symbol as TsSymbol } from "typescript/sync";
import { getSymbolAtLocation, getTypeAtLocation } from "./checkerCache.js";
import { symbolAtNode } from "./symbolAtNode.js";
import { getDeclarations } from "./symbolDeclarations.js";

export interface JsDocTagInfo {
    name: string;
    text: string;
}

const tagsCache = new WeakMap<TsSymbol | Node, readonly JsDocTagInfo[]>();
const commentCache = new WeakMap<TsSymbol | Node, string>();
const memberNamesCache = new WeakMap<Node, Map<string, number>>();

/**
 * How often each name is declared. Empty if the name of a member is not known from the syntax tree.
 */
function getMemberNames(owner: InterfaceDeclaration | TypeLiteralNode): Map<string, number> {
    let names = memberNamesCache.get(owner);

    if (!names) {
        names = new Map();

        for (const member of owner.members) {
            const name = (member as Node & { name?: Node }).name;

            if (!name) {
                continue;
            } else if (!isIdentifier(name) && !isStringLiteral(name) && !isNumericLiteral(name)) {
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
 * The documentation of a node that is the only declaration of its symbol can be read without looking up the symbol,
 * which is a request to the compiler for every property. All declarations of a symbol contribute to its
 * documentation, so this must not be true for a property that is declared more than once.
 */
function isOnlyDeclaration(node: Node): node is PropertySignatureDeclaration & { name: Identifier | StringLiteral } {
    if (!isPropertySignatureDeclaration(node) || !isRemoteNode(node)) {
        return false;
    }

    const owner = node.parent;
    const name = node.name;

    if (!isIdentifier(name) && !isStringLiteral(name)) {
        return false;
    } else if (isInterfaceDeclaration(owner)) {
        // An interface can have several declarations that declare the same property, and it can be merged with a
        // class. Other declarations with the same name, like variables and namespaces, do not declare properties.
        const owners = getDeclarations(symbolAtNode(owner)).filter(
            (declaration) => isInterfaceDeclaration(declaration) || isClassDeclaration(declaration),
        );
        if (owners.length !== 1) {
            return false;
        }
    } else if (!isTypeLiteralNode(owner)) {
        return false;
    }

    return getMemberNames(owner).get(name.text) === 1;
}

/**
 * The position of a JSDoc node is the position of the first comment in front of the documented node, so the text of
 * the node itself can include other comments.
 */
export function getJsDocText(jsDoc: JSDoc): string {
    const text = jsDoc.getSourceFile().text;
    const range = getLeadingCommentRanges(text, jsDoc.pos)?.find((comment) => comment.end === jsDoc.end);

    return text.slice(range?.pos ?? jsDoc.pos, jsDoc.end);
}

export function getJsDocTags(node: Node): readonly JsDocTagInfo[] {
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

function readJsDocTags(declarations: readonly Node[]): JsDocTagInfo[] {
    const infos: JsDocTagInfo[] = [];

    for (const declaration of new Set(declarations)) {
        const tags = getJSDocTags(declaration);

        // Comments containing @typedef or @callback are not associated with a particular declaration, unless they
        // also have @param or @return tags.
        const hasTypedef = tags.some(
            (tag) => tag.kind === SyntaxKind.JSDocTypedefTag || tag.kind === SyntaxKind.JSDocCallbackTag,
        );
        const hasParamOrReturn = tags.some(
            (tag) => tag.kind === SyntaxKind.JSDocParameterTag || tag.kind === SyntaxKind.JSDocReturnTag,
        );
        if (hasTypedef && !hasParamOrReturn) {
            continue;
        }

        for (const tag of tags) {
            infos.push({ name: tag.tagName.text, text: renderJsDocTagText(tag) });
        }

        for (const node of getJSDocCommentsAndTags(declaration)) {
            if (isJSDoc(node)) {
                infos.push(...readDoubleAtTags(node));
            }
        }
    }

    return infos;
}

/**
 * Renders the text of a tag like `JSDocTagInfo.text` of TypeScript 6, which kept the names and types that are parsed
 * out of the comment of some tags.
 */
function renderJsDocTagText(tag: JSDocTag): string {
    const comment = renderJsDocComment(tag.comment, "");
    let prefix: string | undefined;

    if (isJSDocThrowsTag(tag) || isJSDocTypeTag(tag) || isJSDocSatisfiesTag(tag)) {
        prefix = tag.typeExpression?.getText();
    } else if (isJSDocImplementsTag(tag) || isJSDocAugmentsTag(tag)) {
        prefix = tag.className.getText();
    } else if (isJSDocSeeTag(tag)) {
        prefix = tag.nameExpression?.getText();
    } else if (
        isJSDocParameterTag(tag) ||
        isJSDocPropertyTag(tag) ||
        isJSDocTypedefTag(tag) ||
        isJSDocCallbackTag(tag)
    ) {
        prefix = tag.name?.getText();
    } else if (isJSDocTemplateTag(tag)) {
        const { constraint, typeParameters } = tag;
        const parts = typeParameters.map((typeParameter) => typeParameter.getText()).join(", ");
        prefix = [constraint?.getText(), parts].filter(Boolean).join(" ") || undefined;
    }

    if (prefix === undefined || !comment) {
        return prefix ?? comment;
    }

    // `@see https://example.com` is parsed as the name `https` followed by the comment `://example.com`.
    return /^https?$/.test(prefix) ? prefix + comment : `${prefix} ${comment}`;
}

/**
 * Tags in code spans are not tags.
 */
function maskCodeSpans(text: string): string {
    return text.replaceAll(/`[^`\n]*`/g, (span) => "_".repeat(span.length));
}

/**
 * TypeScript 6 parsed `@@tag` like `@tag`, so it ended the comment or the tag in front of it. TypeScript 7 does not
 * parse it as a tag, so it stays in that text.
 */
function cutAtDoubleAtTag(text: string): string {
    if (!text.includes("@@")) {
        return text;
    }

    // TypeScript 6 trimmed the text in front of a tag, including the line break before it.
    const index = maskCodeSpans(text).search(/(?<=^|\s)@@/);
    return index === -1 ? text : text.slice(0, index).trimEnd();
}

function readDoubleAtTags(jsDoc: JSDoc): JsDocTagInfo[] {
    const comment = getJsDocText(jsDoc);
    if (!comment.includes("@@")) {
        return [];
    }

    const text = comment.replaceAll(/^\/\*\*|\*\/$/g, "").replaceAll(/^[ \t]*\*?/gm, "");
    // Like TypeScript, an `@` after whitespace and before non-whitespace starts a tag.
    const starts = [...maskCodeSpans(text).matchAll(/(?<=^|\s)@(?=\S)/g)].map((match) => match.index);
    const infos: JsDocTagInfo[] = [];

    starts.forEach((start, i) => {
        const match = /^@@([\w-]+)/.exec(text.slice(start));
        if (match) {
            const tagText = text.slice(start + match[0].length, starts[i + 1]);
            infos.push({ name: match[1], text: tagText.replaceAll(/^[ \t]+|[ \t\r]+$/gm, "").trim() });
        }
    });

    return infos;
}

function hasInheritDocTag(declaration: Node): boolean {
    return getJSDocTags(declaration).some(
        (tag) => tag.tagName.text === "inheritDoc" || tag.tagName.text === "inheritdoc",
    );
}

/**
 * Members of classes and interfaces without a comment, or with an `@inheritDoc` tag, inherit the comment of the member
 * that they override.
 * Returns `undefined` if the node does not declare a symbol.
 */
export function getDocumentationComment(node: Node, checker: Checker): string | undefined {
    if (isOnlyDeclaration(node)) {
        return getInheritedDocumentationComment(node, [node], node.name.text, checker, new Set());
    }

    const symbol = symbolAtNode(node);

    return symbol && getSymbolDocumentationComment(symbol, checker, new Set());
}

function getSymbolDocumentationComment(symbol: TsSymbol, checker: Checker, seen: Set<TsSymbol | Node>): string {
    return getInheritedDocumentationComment(symbol, getDeclarations(symbol), symbol.name, checker, seen);
}

/**
 * @param key - The symbol of the declarations, or the only declaration of a symbol that was not looked up.
 */
function getInheritedDocumentationComment(
    key: TsSymbol | Node,
    declarations: readonly Node[],
    name: string,
    checker: Checker,
    seen: Set<TsSymbol | Node>,
): string {
    const cached = commentCache.get(key);
    if (cached !== undefined) {
        return cached;
    }

    if (seen.has(key)) {
        return "";
    }
    seen.add(key);

    const ownComment = getOwnDocumentationComment(declarations, checker);
    const comment =
        ownComment && !declarations.some(hasInheritDocTag)
            ? ownComment
            : [getBaseDocumentationComment(declarations, name, checker, seen), ownComment].filter(Boolean).join(" \n ");
    commentCache.set(key, comment);

    return comment;
}

function getOwnDocumentationComment(declarations: readonly Node[], checker: Checker): string {
    const comments = new Set<string>();

    for (const declaration of new Set(declarations)) {
        // Parameters are documented by their own comments and by the @param tags of their function.
        for (const node of getJSDocCommentsAndTags(declaration)) {
            const comment = renderJsDocComment(node.comment, " ", checker).trimEnd();
            if (comment) {
                comments.add(comment);
            }
        }
    }

    return [...comments].join(" \n ");
}

function getBaseDocumentationComment(
    declarations: readonly Node[],
    name: string,
    checker: Checker,
    seen: Set<TsSymbol | Node>,
): string {
    for (const declaration of declarations) {
        let owner: Node;

        if (isParameterDeclaration(declaration) && isConstructorDeclaration(declaration.parent)) {
            // Parameter properties are members of the class of the constructor.
            owner = declaration.parent.parent;
        } else if (
            isPropertySignatureDeclaration(declaration) ||
            isPropertyDeclaration(declaration) ||
            isMethodSignatureDeclaration(declaration) ||
            isMethodDeclaration(declaration)
        ) {
            owner = declaration.parent;
        } else {
            continue;
        }

        if (!isInterfaceDeclaration(owner) && !isClassDeclaration(owner)) {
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
 * Without a type checker, the names of links are rendered like names that cannot be resolved.
 */
function renderJsDocComment(
    comment: readonly JSDocComment[] | undefined,
    separator: string,
    checker?: Checker,
): string {
    const parts: string[] = [];

    for (const node of comment ?? []) {
        if (node.kind === SyntaxKind.JSDocText) {
            parts.push(node.text);
        } else {
            parts.push(...getLinkParts(node, checker));
        }
    }

    return cutAtDoubleAtTag(parts.join(separator));
}

function getLinkParts(link: JSDocLink | JSDocLinkCode | JSDocLinkPlain, checker?: Checker): string[] {
    const prefix =
        link.kind === SyntaxKind.JSDocLinkCode
            ? "linkcode"
            : link.kind === SyntaxKind.JSDocLinkPlain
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
            if (text[i] === "<") {
                brackets++;
            }
            if (text[i] === ">") {
                brackets--;
            }
            if (brackets === 0) {
                return i + 1;
            }
        }
    }

    return 0;
}
