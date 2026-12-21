import { SyntaxKind, type RestTypeNode } from "typescript/ast";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { RestType } from "../Type/RestType.js";

export class RestTypeNodeParser implements SubNodeParser {
    public constructor(protected childNodeParser: NodeParser) {}
    public supportsNode(node: RestTypeNode): boolean {
        return node.kind === SyntaxKind.RestType;
    }
    public createType(node: RestTypeNode, context: Context): BaseType {
        return new RestType(this.childNodeParser.createType(node.type, context));
    }
}
