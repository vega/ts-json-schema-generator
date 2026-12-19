import type * as ts from "typescript/ast";
import { getJsDocTags } from "./jsDocTags.js";

export function hasJsDocTag(node: ts.Node, tagName: string): boolean {
    return getJsDocTags(node).some((tag) => tag.name === tagName);
}
