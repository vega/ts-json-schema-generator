import type * as ts from "typescript/ast";
import { getJsDocTags, hasDoubleAtJsDocTag } from "./jsDocTags.js";
import { symbolAtNode } from "./symbolAtNode.js";

export function hasJsDocTag(node: ts.Node, tagName: string): boolean {
    const symbol = symbolAtNode(node);

    if (!symbol) {
        return false;
    }

    return getJsDocTags(symbol).some((tag) => tag.name === tagName) || hasDoubleAtJsDocTag(symbol, tagName);
}
