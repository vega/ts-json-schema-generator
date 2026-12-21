import type { Node } from "typescript/ast";
import type { NodeParser } from "../NodeParser.js";

export interface SubNodeParser extends NodeParser {
    supportsNode(node: Node): boolean;
}
