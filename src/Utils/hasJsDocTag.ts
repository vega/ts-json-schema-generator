import type { Node } from "typescript/ast";
import { getJsDocTags } from "./jsDocTags.js";

export function hasJsDocTag(node: Node, tagName: string): boolean {
    return getJsDocTags(node).some((tag) => tag.name === tagName);
}
