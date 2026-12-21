import { SyntaxKind, type InferTypeNode } from "typescript/ast";
import type { Checker } from "typescript/sync";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { InferType } from "../Type/InferType.js";

export class InferTypeNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
    ) {}

    public supportsNode(node: InferTypeNode): boolean {
        return node.kind === SyntaxKind.InferType;
    }

    public createType(node: InferTypeNode, _context: Context): BaseType {
        return new InferType(node.typeParameter.name.text);
    }
}
