import * as ts from "typescript/ast";
import type { Checker } from "typescript/sync";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { BooleanType } from "../Type/BooleanType.js";
import { IntersectionType } from "../Type/IntersectionType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { NeverType } from "../Type/NeverType.js";
import { NumberType } from "../Type/NumberType.js";
import { ObjectType } from "../Type/ObjectType.js";
import { PrimitiveType } from "../Type/PrimitiveType.js";
import { StringType } from "../Type/StringType.js";
import { UndefinedType } from "../Type/UndefinedType.js";
import { UnionType } from "../Type/UnionType.js";
import { isLiteralUnion } from "../TypeFormatter/LiteralUnionTypeFormatter.js";
import { derefType } from "../Utils/derefType.js";
import { uniqueTypeArray } from "../Utils/uniqueTypeArray.js";

export class IntersectionNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
    ) {}

    public supportsNode(node: ts.IntersectionTypeNode): boolean {
        return node.kind === ts.SyntaxKind.IntersectionType;
    }

    public createType(node: ts.IntersectionTypeNode, context: Context): BaseType {
        return createIntersectionType(node.types.map((subnode) => this.childNodeParser.createType(subnode, context)));
    }
}

export function createIntersectionType(types: BaseType[]): BaseType {
    // if any type is never, the intersection type resolves to never
    if (types.filter((t) => t instanceof NeverType).length) {
        return new NeverType();
    }

    // handle autocomplete hacks like `string & {}`
    if (types.length === 2 && types.some((t) => isEmptyObject(t))) {
        if (types.some((t) => t instanceof StringType)) {
            return new StringType(true);
        }
        const nonObject = types.find((t) => !isEmptyObject(t));
        if (nonObject instanceof LiteralType || (nonObject instanceof UnionType && isLiteralUnion(nonObject))) {
            return nonObject;
        }
    }

    return translate(types);
}

function isEmptyObject(x: BaseType) {
    const t = derefType(x);
    return t instanceof ObjectType && !t.getAdditionalProperties() && !t.getProperties().length;
}

function derefAndFlattenUnions(type: BaseType): BaseType[] {
    const derefed = derefType(type);
    return derefed instanceof UnionType
        ? derefed.getTypes().reduce((result: BaseType[], derefedType: BaseType) => {
              result.push(...derefAndFlattenUnions(derefedType));
              return result;
          }, [])
        : [type];
}

function isLiteralMatchingPrimitive(literal: LiteralType, primitive: PrimitiveType): boolean {
    const value = literal.getValue();
    if (primitive instanceof StringType) {
        return typeof value === "string";
    }
    if (primitive instanceof NumberType) {
        return typeof value === "number";
    }
    if (primitive instanceof BooleanType) {
        return typeof value === "boolean";
    }
    return false;
}

/**
 * Resolves a single flattened intersection branch to its narrowed type, or `undefined` if the branch conflicts (`never`).
 */
function resolveIntersectionBranch(types: BaseType[]): BaseType | undefined {
    if (types.some((c) => c instanceof UndefinedType)) {
        return new UndefinedType();
    }

    const primitives = uniqueTypeArray(
        types.map(derefType).filter((c): c is PrimitiveType => c instanceof PrimitiveType),
    );
    const literals = uniqueTypeArray(types.map(derefType).filter((c): c is LiteralType => c instanceof LiteralType));

    if (primitives.length > 1 || literals.length > 1) {
        return undefined;
    }

    if (literals.length === 1) {
        const literal = literals[0];
        if (primitives.length === 1) {
            if (!isLiteralMatchingPrimitive(literal, primitives[0])) {
                return undefined;
            }
            const nonPrimitiveOrLiteral = types.filter((t) => {
                const derefed = derefType(t);
                return !(derefed instanceof PrimitiveType) && !(derefed instanceof LiteralType);
            });
            return nonPrimitiveOrLiteral.length === 0
                ? literal
                : new IntersectionType([literal, ...nonPrimitiveOrLiteral]);
        }
        return types.length === 1 ? types[0] : new IntersectionType(types);
    }

    if (primitives.length === 1) {
        return primitives[0];
    }

    return types.length === 1 ? types[0] : new IntersectionType(types);
}

/**
 * Translates the given intersection type into a union type if necessary so `A & (B | C)` becomes
 * `(A & B) | (A & C)`. If no translation is needed then the original intersection type is returned.
 */
export function translate(types: BaseType[]): BaseType {
    types = uniqueTypeArray(types);

    if (types.length === 1) {
        return types[0];
    }

    const unions = types.map(derefAndFlattenUnions);
    const result: BaseType[] = [];

    function process(i: number, t: BaseType[] = []) {
        for (const type of unions[i]) {
            const currentTypes = uniqueTypeArray([...t, type]);
            if (i < unions.length - 1) {
                process(i + 1, currentTypes);
            } else {
                const resolved = resolveIntersectionBranch(currentTypes);
                if (resolved) {
                    result.push(resolved);
                }
            }
        }
    }

    process(0);

    const uniqueResult = uniqueTypeArray(result);
    if (uniqueResult.length === 0) {
        return new NeverType();
    }

    if (uniqueResult.length === 1) {
        return uniqueResult[0];
    }

    return new UnionType(uniqueResult);
}
