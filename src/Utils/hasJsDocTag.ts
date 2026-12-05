import type * as ts from "typescript/ast";
import { getJsDocTags } from "./jsDocTags.js";
import { symbolAtNode } from "./symbolAtNode.js";

export function hasJsDocTag(node: ts.Node, tagName: string): boolean {
    const symbol = symbolAtNode(node);

    return !!symbol && getJsDocTags(symbol).some((tag) => tag.name === tagName);
}
