import type * as ts from "typescript/ast";
import type { NodeParser } from "../NodeParser.js";

export interface SubNodeParser extends NodeParser {
    supportsNode(node: ts.Node): boolean;
}
