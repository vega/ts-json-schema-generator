import {
    getJSDocCommentsAndTags,
    getJSDocTags,
    isBindingElement,
    isClassDeclaration,
    isClassExpression,
    isClassStaticBlockDeclaration,
    isConstructorDeclaration,
    isEmptyStatement,
    isEnumDeclaration,
    isExportAssignment,
    isExportDeclaration,
    isExpressionStatement,
    isFunctionDeclaration,
    isFunctionLike,
    isIdentifier,
    isImportDeclaration,
    isImportEqualsDeclaration,
    isIndexSignatureDeclaration,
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
    isModuleDeclaration,
    isNamedImports,
    isNamespaceExport,
    isNamespaceExportDeclaration,
    isNamespaceImport,
    isNumericLiteral,
    isParameterDeclaration,
    isPropertyDeclaration,
    isPropertySignatureDeclaration,
    isSourceFile,
    isStringLiteral,
    isTypeAliasDeclaration,
    isTypeLiteralNode,
    isVariableStatement,
    ScriptKind,
    SyntaxKind,
    type BindingName,
    type ClassDeclaration,
    type ClassExpression,
    type EnumDeclaration,
    type EnumMember,
    type FunctionDeclaration,
    type IndexSignatureDeclaration,
    type InterfaceDeclaration,
    type JSDoc,
    type JSDocComment,
    type JSDocLink,
    type JSDocLinkCode,
    type JSDocLinkPlain,
    type JSDocTag,
    type Node,
    type ParameterDeclaration,
    type PropertyDeclaration,
    type PropertySignatureDeclaration,
    type SourceFile,
    type TypeAliasDeclaration,
    type TypeLiteralNode,
} from "typescript/ast";
import { getLeadingCommentRanges } from "typescript/ast/scanner";
import { isRemoteNode, type Checker, type Symbol as TsSymbol } from "typescript/sync";
import { getSymbolAtLocation, getTypeAtLocation } from "./checkerCache.js";
import { isWithoutSymbol, symbolAtNode } from "./symbolAtNode.js";
import { getDeclarations } from "./symbolDeclarations.js";

export interface JsDocTagInfo {
    name: string;
    text: string;
}

const tagsCache = new WeakMap<TsSymbol | Node, readonly JsDocTagInfo[]>();
const noTags: readonly JsDocTagInfo[] = [];
const commentCache = new WeakMap<TsSymbol | Node, string>();
const memberNamesCache = new WeakMap<Node, Map<string, number>>();

/**
 * All index signatures of a type share one symbol.
 */
const indexSignatureName = "[index signature]";

type MemberOwner = InterfaceDeclaration | TypeLiteralNode | ClassDeclaration | ClassExpression | EnumDeclaration;

/**
 * How often each name is declared. Empty if the name of a member is not known from the syntax tree.
 */
function getMemberNames(owner: MemberOwner): Map<string, number> {
    let names = memberNamesCache.get(owner);

    if (!names) {
        names = new Map();
        const members: Node[] = [...owner.members];

        // Parameter properties are members of the class too.
        for (const member of owner.members) {
            if (isConstructorDeclaration(member)) {
                members.push(...member.parameters.filter((parameter) => parameter.modifiers?.length));
            }
        }

        for (const member of members) {
            const name = isIndexSignatureDeclaration(member)
                ? indexSignatureName
                : (member as Node & { name?: Node }).name;

            if (!name) {
                continue;
            } else if (typeof name === "string") {
                names.set(name, (names.get(name) ?? 0) + 1);
                continue;
            } else if (!isIdentifier(name) && !isStringLiteral(name) && !isNumericLiteral(name)) {
                names.clear();
                break;
            }

            // The symbol of a numeric name is named by its value, like `1` for `1.0` or `0x1`.
            const text = isNumericLiteral(name) ? String(Number(name.text)) : name.text;
            names.set(text, (names.get(text) ?? 0) + 1);
        }

        memberNamesCache.set(owner, names);
    }

    return names;
}

function isTypeScriptFile(file: SourceFile): boolean {
    return file.scriptKind === ScriptKind.TS || file.scriptKind === ScriptKind.TSX;
}

/**
 * The binder of each kind gives these nodes a symbol of their own that no other node can join.
 */
const anonymousDeclarationKinds = new Set<SyntaxKind>([
    SyntaxKind.TypeLiteral,
    SyntaxKind.MappedType,
    SyntaxKind.FunctionType,
    SyntaxKind.ConstructorType,
    SyntaxKind.ObjectLiteralExpression,
    SyntaxKind.ArrowFunction,
    SyntaxKind.FunctionExpression,
    SyntaxKind.ClassExpression,
]);

const topLevelDeclarationKinds = new Set<SyntaxKind>([
    SyntaxKind.InterfaceDeclaration,
    SyntaxKind.TypeAliasDeclaration,
    SyntaxKind.ClassDeclaration,
    SyntaxKind.EnumDeclaration,
    SyntaxKind.FunctionDeclaration,
]);

type TopLevelDeclaration =
    | InterfaceDeclaration
    | TypeAliasDeclaration
    | ClassDeclaration
    | EnumDeclaration
    | FunctionDeclaration;

type Member = PropertySignatureDeclaration | PropertyDeclaration | EnumMember | IndexSignatureDeclaration;

const memberKinds = new Set<SyntaxKind>([
    SyntaxKind.PropertySignature,
    SyntaxKind.PropertyDeclaration,
    SyntaxKind.EnumMember,
    SyntaxKind.IndexSignature,
]);

/**
 * One request for a symbol takes about as long as reading the names of the statements in 10,000 characters of
 * TypeScript, and less than that in declaration files, which have more comments. A file is read once the requests for
 * its declarations so far would have taken as long, so a file asked about once is only read if it is small, and
 * `lib.es5.d.ts` only after 22 asks. The length of the text stands for the number of statements, which cannot be
 * counted without creating a node for each of them.
 */
const charactersPerRequest = 10_000;

const topLevelNamesCache = new WeakMap<SourceFile, Map<string, number> | undefined>();
const topLevelAsks = new WeakMap<SourceFile, number>();
// A declaration asked about before its file was read keeps its answer: its symbol is already loaded.
const onlyTopLevelCache = new WeakMap<Node, boolean>();

function addBindingNames(name: BindingName, names: Map<string, number>): void {
    if (isIdentifier(name)) {
        names.set(name.text, (names.get(name.text) ?? 0) + 1);
        return;
    }

    for (const element of name.elements) {
        if (isBindingElement(element) && element.name) {
            addBindingNames(element.name, names);
        }
    }
}

/**
 * How often each name is declared by the statements of a file. Undefined if a statement can declare a name in the
 * scope of the file that is not read here, like a `var` in a block, or if the file is not worth reading yet.
 */
function getTopLevelNames(file: SourceFile): Map<string, number> | undefined {
    if (topLevelNamesCache.has(file)) {
        return topLevelNamesCache.get(file);
    }

    const asks = (topLevelAsks.get(file) ?? 0) + 1;
    topLevelAsks.set(file, asks);
    if (asks * charactersPerRequest < file.end) {
        return undefined;
    }

    let names: Map<string, number> | undefined = new Map<string, number>();
    const add = (name: Node | undefined) => {
        if (name && (isIdentifier(name) || isStringLiteral(name))) {
            names!.set(name.text, (names!.get(name.text) ?? 0) + 1);
        }
    };

    for (const statement of file.statements) {
        if (
            isInterfaceDeclaration(statement) ||
            isTypeAliasDeclaration(statement) ||
            isClassDeclaration(statement) ||
            isEnumDeclaration(statement) ||
            isFunctionDeclaration(statement) ||
            isModuleDeclaration(statement) ||
            isImportEqualsDeclaration(statement) ||
            isNamespaceExportDeclaration(statement)
        ) {
            add(statement.name);
        } else if (isVariableStatement(statement)) {
            for (const declaration of statement.declarationList.declarations) {
                addBindingNames(declaration.name, names);
            }
        } else if (isImportDeclaration(statement)) {
            const clause = statement.importClause;
            const bindings = clause?.namedBindings;
            add(clause?.name);
            if (bindings && isNamespaceImport(bindings)) {
                add(bindings.name);
            } else if (bindings && isNamedImports(bindings)) {
                bindings.elements.forEach((element) => add(element.name));
            }
        } else if (isExportDeclaration(statement)) {
            if (statement.exportClause && isNamespaceExport(statement.exportClause)) {
                add(statement.exportClause.name);
            } else {
                statement.exportClause?.elements.forEach((element) => add(element.name));
            }
        } else if (
            !isExportAssignment(statement) &&
            !isExpressionStatement(statement) &&
            !isEmptyStatement(statement)
        ) {
            names = undefined;
            break;
        }
    }

    topLevelNamesCache.set(file, names);
    return names;
}

/**
 * The symbol of a declaration is the symbol of the binder, which only merges declarations of the same file. A
 * statement of a TypeScript file whose name no other statement declares is the only declaration of its symbol.
 */
function isTopLevelDeclarationKind(node: Node): node is TopLevelDeclaration {
    return topLevelDeclarationKinds.has(node.kind);
}

function isMemberKind(node: Node): node is Member {
    return memberKinds.has(node.kind);
}

function isOnlyTopLevelDeclaration(node: TopLevelDeclaration): boolean {
    let only = onlyTopLevelCache.get(node);

    if (only === undefined) {
        const file = node.parent;
        const name = node.name;

        only =
            isSourceFile(file) &&
            isTypeScriptFile(file) &&
            name !== undefined &&
            // A default export is declared as `default`, which other default exports can share.
            !node.modifiers?.some((modifier) => modifier.kind === SyntaxKind.DefaultKeyword) &&
            getTopLevelNames(file)?.get(name.text) === 1;
        onlyTopLevelCache.set(node, only);
    }

    return only;
}

/**
 * The documentation of a node that is the only declaration of its symbol can be read without looking up the symbol,
 * which is a request to the compiler. All declarations of a symbol contribute to its documentation, so this must not
 * be true for a node whose symbol has other declarations.
 */
export function isOnlyDeclaration(node: Node): boolean {
    // Most nodes are not declarations, so the kind is checked first.
    const kind = node.kind;

    if (anonymousDeclarationKinds.has(kind)) {
        return isRemoteNode(node) && isTypeScriptFile(node.getSourceFile());
    } else if (isMemberKind(node)) {
        return isRemoteNode(node) && isTypeScriptFile(node.getSourceFile()) && isOnlyMember(node);
    } else if (kind === SyntaxKind.Parameter) {
        return (
            isRemoteNode(node) &&
            isTypeScriptFile(node.getSourceFile()) &&
            isParameterDeclaration(node) &&
            isOnlyParameter(node)
        );
    }

    return isTopLevelDeclarationKind(node) && isRemoteNode(node) && isOnlyTopLevelDeclaration(node);
}

function isOnlyMember(node: Member): boolean {
    const owner = node.parent;
    let name: string;

    if (isIndexSignatureDeclaration(node)) {
        name = indexSignatureName;
    } else if (isIdentifier(node.name) || isStringLiteral(node.name)) {
        name = node.name.text;
    } else {
        return false;
    }

    if (isInterfaceDeclaration(owner)) {
        // An interface can have several declarations that declare the same property, and it can be merged with a
        // class. Other declarations with the same name, like variables and namespaces, do not declare properties.
        if (!isOnlyTopLevelDeclaration(owner)) {
            const owners = getDeclarations(symbolAtNode(owner)).filter(
                (declaration) => isInterfaceDeclaration(declaration) || isClassDeclaration(declaration),
            );
            if (owners.length !== 1) {
                return false;
            }
        }
    } else if (isClassDeclaration(owner) || isEnumDeclaration(owner)) {
        // A namespace with the same name can declare static members of a class and members of an enum.
        if (!isOnlyTopLevelDeclaration(owner)) {
            return false;
        }
    } else if (!isTypeLiteralNode(owner) && !isClassExpression(owner)) {
        return false;
    }

    return getMemberNames(owner).get(name) === 1;
}

/**
 * Whether a `var` or another declaration of a function body can share the name, without looking into nested
 * functions, which have their own scope.
 */
function declaresName(body: Node, name: string): boolean {
    let found = false;

    const visit = (node: Node): void => {
        const nodeName = (node as Node & { name?: Node }).name;

        if (found || (nodeName && isIdentifier(nodeName) && nodeName.text === name)) {
            found = true;
        } else if (!isFunctionLike(node) && !isClassStaticBlockDeclaration(node)) {
            node.forEachChild(visit);
        }
    };
    body.forEachChild(visit);

    return found;
}

/**
 * A parameter property is also a member of its class, and a `var` in the body of the function joins the parameter
 * with the same name.
 */
function isOnlyParameter(node: ParameterDeclaration): boolean {
    if (node.modifiers?.length || !isIdentifier(node.name)) {
        return false;
    }

    const name = node.name.text;
    const owner = node.parent;
    const names = new Map<string, number>();

    if (!isFunctionLike(owner)) {
        return false;
    }

    for (const parameter of owner.parameters) {
        if (!isParameterDeclaration(parameter)) {
            return false;
        }
        addBindingNames(parameter.name, names);
    }

    const body = "body" in owner ? owner.body : undefined;
    return names.get(name) === 1 && !(body && declaresName(body, name));
}

/**
 * Only members use the name, to find the members that they override.
 */
function getDeclarationName(node: Node): string {
    const name = (node as Node & { name?: Node }).name;
    return name && (isIdentifier(name) || isStringLiteral(name)) ? name.text : "";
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
        // Most nodes asked about, like type references and keywords, have no symbol and so no tags. They are not
        // cached, which saves an entry for each of them.
        if (isWithoutSymbol(node)) {
            return noTags;
        } else if (isOnlyDeclaration(node)) {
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
        return getInheritedDocumentationComment(node, [node], getDeclarationName(node), checker, new Set());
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
