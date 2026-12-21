import { SyntaxKind, type FunctionTypeNode, type ParameterDeclaration } from "typescript/ast";
import type { NodeParser } from "../NodeParser.js";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";

export class ParameterParser implements SubNodeParser {
    constructor(protected childNodeParser: NodeParser) {}

    public supportsNode(node: ParameterDeclaration): boolean {
        return node.kind === SyntaxKind.Parameter;
    }
    public createType(node: FunctionTypeNode, context: Context): BaseType {
        return this.childNodeParser.createType(node.type, context);
    }
}
