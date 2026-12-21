import type { KeywordTypeNode } from "typescript/ast";
import type { Checker } from "typescript/sync";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { HiddenType } from "../Type/HiddenType.js";
import { isNodeHidden } from "../Utils/isHidden.js";

export class HiddenNodeParser implements SubNodeParser {
    public constructor(protected typeChecker: Checker) {}

    public supportsNode(node: KeywordTypeNode): boolean {
        return isNodeHidden(node);
    }

    public createType(_node: KeywordTypeNode, _context: Context): BaseType {
        return new HiddenType();
    }
}
