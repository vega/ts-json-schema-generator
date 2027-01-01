import { SyntaxKind, type TypeOperatorNode } from "typescript/ast";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { ArrayType } from "../Type/ArrayType.js";
import type { BaseType } from "../Type/BaseType.js";
import { NumberType } from "../Type/NumberType.js";
import { StringType } from "../Type/StringType.js";
import { UnionType } from "../Type/UnionType.js";
import { derefType } from "../Utils/derefType.js";
import { getIndexType, getTypeKeys } from "../Utils/typeKeys.js";

export function createKeyofType(type: BaseType): BaseType {
    const derefed = derefType(type);
    if (derefed instanceof ArrayType) {
        return new NumberType();
    }
    const keys = getTypeKeys(type);
    if (getIndexType(derefed)) {
        return new UnionType([...keys, new StringType()]);
    }

    if (keys.length === 1) {
        return keys[0];
    }

    return new UnionType(keys);
}

export class TypeOperatorNodeParser implements SubNodeParser {
    public constructor(protected childNodeParser: NodeParser) {}

    public supportsNode(node: TypeOperatorNode): boolean {
        return node.kind === SyntaxKind.TypeOperator;
    }

    public createType(node: TypeOperatorNode, context: Context): BaseType {
        const type = this.childNodeParser.createType(node.type, context);
        const derefed = derefType(type);
        // Remove readonly modifier from type
        if (node.operator === SyntaxKind.ReadonlyKeyword && derefed) {
            return derefed;
        }

        return createKeyofType(type);
    }
}
