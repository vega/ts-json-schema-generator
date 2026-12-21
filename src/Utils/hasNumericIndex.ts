import { isIndexSignatureDeclaration, type Node } from "typescript/ast";
import type { Context, NodeParser } from "../NodeParser.js";
import { NumberType } from "../Type/NumberType.js";
import { derefType } from "./derefType.js";

/**
 * A type with both a `number` and a `string` index signature is not numeric: the `string` one also allows other keys.
 */
export function hasNumericIndex(members: readonly Node[], parser: NodeParser, context: Context): boolean {
    const signatures = members.filter(isIndexSignatureDeclaration);
    const keyType = signatures.length === 1 ? signatures[0].parameters[0]?.type : undefined;
    return !!keyType && derefType(parser.createType(keyType, context)) instanceof NumberType;
}
