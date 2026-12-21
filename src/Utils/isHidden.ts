import type { Node } from "typescript/ast";
import { hasJsDocTag } from "./hasJsDocTag.js";

export function isNodeHidden(node: Node): boolean {
    return hasJsDocTag(node, "hidden");
}
