import { SyntaxKind, type ThisTypeNode } from "typescript/ast";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { UnknownType } from "../Type/UnknownType.js";

/** `this` in a method return type is only needed for assignability of the method itself. */
export class ThisTypeNodeParser implements SubNodeParser {
    public supportsNode(node: ThisTypeNode): boolean {
        return node.kind === SyntaxKind.ThisType;
    }

    public createType(): BaseType {
        return new UnknownType();
    }
}
