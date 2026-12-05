import type * as ts from "typescript/ast";
import type { Type } from "typescript/sync";
import type { Context } from "./NodeParser.js";
import type { BaseType } from "./Type/BaseType.js";

/**
 * Creates types from the types of the TypeScript type checker.
 *
 * Most types are created from the nodes of the syntax tree by a {@link NodeParser}. Some types are not written down
 * in the source code, because TypeScript infers them, for example the type of a property without a type annotation
 * or the return type of a call expression. A type parser creates the types for these cases.
 */
export interface TypeParser {
    /**
     * @param type - The type of the type checker to create the type for.
     * @param node - The node that the type was inferred for.
     * @param context - The context of the node.
     */
    createType(type: Type, node: ts.Node, context: Context): BaseType;
}
