import type * as ts from "typescript/ast";
import { hasJsDocTag } from "./hasJsDocTag.js";

export function isNodeHidden(node: ts.Node): boolean {
    return hasJsDocTag(node, "hidden");
}
