import type { Node } from "typescript/ast";
import type { Type } from "typescript/sync";
import type { Context } from "./NodeParser.js";
import type { BaseType } from "./Type/BaseType.js";

/**
 * Creates the types that are not written down in the source code because TypeScript infers them, like the type of a
 * property without a type annotation. All other types are created from their nodes by a {@link NodeParser}.
 */
export interface TypeParser {
    createType(type: Type, node: Node, context: Context): BaseType;
}
