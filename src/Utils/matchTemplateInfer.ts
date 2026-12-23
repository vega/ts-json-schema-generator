import { isInferTypeNode, SyntaxKind, type TemplateLiteralTypeNode, type TypeNode } from "typescript/ast";
import type { Context, NodeParser } from "../NodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { NumberType } from "../Type/NumberType.js";
import { UnionType } from "../Type/UnionType.js";
import { derefType } from "./derefType.js";
import { isAssignableTo } from "./isAssignableTo.js";

type TemplatePart =
    | { kind: "text"; value: string }
    | { kind: "string" }
    | { kind: "number" }
    | { kind: "infer"; name: string; constraint?: TypeNode };

export function templateHasInfer(node: TemplateLiteralTypeNode): boolean {
    return node.templateSpans.some((span) => isInferTypeNode(span.type));
}

/**
 * Reads a template literal that infers from a string. Undefined means a span is not a literal, `string`,
 * `number`, or `infer`, so the caller should keep the previous conditional check.
 */
export function readTemplateParts(
    node: TemplateLiteralTypeNode,
    parser: NodeParser,
    context: Context,
): TemplatePart[] | undefined {
    const parts: TemplatePart[] = [{ kind: "text", value: node.head.text }];

    for (const span of node.templateSpans) {
        const part = readSpan(span.type, parser, context);
        if (!part) {
            return undefined;
        }
        parts.push(part, { kind: "text", value: span.literal.text });
    }

    return parts;
}

function readSpan(node: TypeNode, parser: NodeParser, context: Context): TemplatePart | undefined {
    if (isInferTypeNode(node)) {
        return { kind: "infer", name: node.typeParameter.name.text, constraint: node.typeParameter.constraint };
    }
    if (node.kind === SyntaxKind.StringKeyword) {
        return { kind: "string" };
    }
    if (node.kind === SyntaxKind.NumberKeyword) {
        return { kind: "number" };
    }

    const type = derefType(parser.createType(node, context));
    if (type instanceof LiteralType) {
        return { kind: "text", value: String(type.getValue()) };
    }
    if (type instanceof UnionType) {
        const values = type.getTypes().map((member) => derefType(member));
        if (values.every((member) => member instanceof LiteralType)) {
            return undefined;
        }
    }

    return undefined;
}

/**
 * Matches one string against a template and records each `infer` binding. Placeholders follow TypeScript:
 * a placeholder before fixed text takes the shortest prefix, a placeholder before another placeholder takes
 * one character, and the last placeholder takes the rest.
 */
export function matchTemplateLiteral(
    text: string,
    parts: readonly TemplatePart[],
    parser: NodeParser,
    context: Context,
): Map<string, BaseType> | undefined {
    const bindings = new Map<string, BaseType>();
    return matchFrom(text, parts, 0, 0, bindings, parser, context) ? bindings : undefined;
}

function matchFrom(
    text: string,
    parts: readonly TemplatePart[],
    partIndex: number,
    pos: number,
    bindings: Map<string, BaseType>,
    parser: NodeParser,
    context: Context,
): boolean {
    if (partIndex === parts.length) {
        return pos === text.length;
    }

    const part = parts[partIndex];
    if (part.kind === "text") {
        if (!text.startsWith(part.value, pos)) {
            return false;
        }
        return matchFrom(text, parts, partIndex + 1, pos + part.value.length, bindings, parser, context);
    }

    const last = parts.slice(partIndex + 1).every((next) => next.kind === "text" && next.value === "");
    if (last) {
        return accept(part, text.slice(pos), bindings, parser, context);
    }

    const next = parts[partIndex + 1];
    if (next.kind !== "text") {
        if (pos >= text.length) {
            return false;
        }
        if (!accept(part, text.slice(pos, pos + 1), bindings, parser, context)) {
            return false;
        }
        return matchFrom(text, parts, partIndex + 1, pos + 1, bindings, parser, context);
    }

    let search = pos;
    while (search <= text.length) {
        const at = text.indexOf(next.value, search);
        if (at < 0) {
            return false;
        }
        const snapshot = new Map(bindings);
        if (
            accept(part, text.slice(pos, at), bindings, parser, context) &&
            matchFrom(text, parts, partIndex + 1, at, bindings, parser, context)
        ) {
            return true;
        }
        bindings.clear();
        snapshot.forEach((value, key) => bindings.set(key, value));
        search = at + 1;
    }

    return false;
}

function accept(
    part: Exclude<TemplatePart, { kind: "text" }>,
    captured: string,
    bindings: Map<string, BaseType>,
    parser: NodeParser,
    context: Context,
): boolean {
    if (part.kind === "string") {
        return true;
    }
    if (part.kind === "number") {
        return numberFromTemplate(captured) !== undefined;
    }

    const inferred = inferCaptured(captured, part.constraint, parser, context);
    if (!inferred) {
        return false;
    }

    const previous = bindings.get(part.name);
    if (previous && previous.getId() !== inferred.getId()) {
        return false;
    }
    bindings.set(part.name, inferred);
    return true;
}

function inferCaptured(
    captured: string,
    constraint: TypeNode | undefined,
    parser: NodeParser,
    context: Context,
): BaseType | undefined {
    if (!constraint) {
        return new LiteralType(captured);
    }

    if (constraint.kind === SyntaxKind.NumberKeyword) {
        return numberFromTemplate(captured);
    }

    const capturedType = new LiteralType(captured);
    const constraintType = parser.createType(constraint, context);
    return isAssignableTo(constraintType, capturedType) ? capturedType : undefined;
}

function numberFromTemplate(text: string): BaseType | undefined {
    if (text.trim() === "") {
        return undefined;
    }

    const value = Number(text);
    if (Number.isNaN(value)) {
        return undefined;
    }

    return String(value) === text ? new LiteralType(value) : new NumberType();
}
