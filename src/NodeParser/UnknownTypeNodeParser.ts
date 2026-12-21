import { SyntaxKind, type KeywordTypeNode } from "typescript/ast";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { UnknownType } from "../Type/UnknownType.js";

export class UnknownTypeNodeParser implements SubNodeParser {
    public supportsNode(node: KeywordTypeNode): boolean {
        return node.kind === SyntaxKind.UnknownKeyword;
    }

    public createType(): BaseType {
        return new UnknownType(false);
    }
}
