import { SyntaxKind, type TypeOperatorNode } from "typescript/ast";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { ArrayType } from "../Type/ArrayType.js";
import { BaseType } from "../Type/BaseType.js";
import { NumberType } from "../Type/NumberType.js";
import { ObjectType } from "../Type/ObjectType.js";
import { StringType } from "../Type/StringType.js";
import { SymbolType } from "../Type/SymbolType.js";
import { UnionType } from "../Type/UnionType.js";
import { derefType } from "../Utils/derefType.js";
import { getTypeKeys } from "../Utils/typeKeys.js";

/**
 * Index signatures can be inherited, like the one of `CSSStyleDeclaration` in the default library.
 */
function hasTypedAdditionalProperties(type: ObjectType): boolean {
    if (type.getAdditionalProperties() instanceof BaseType) {
        return true;
    }

    return type.getBaseTypes().some((baseType) => {
        const base = derefType(baseType);
        return base instanceof ObjectType && hasTypedAdditionalProperties(base);
    });
}

export function createKeyofType(type: BaseType): BaseType {
    const derefed = derefType(type);
    if (derefed instanceof ArrayType) {
        return new NumberType();
    }
    const keys = getTypeKeys(type);
    if (derefed instanceof ObjectType && hasTypedAdditionalProperties(derefed)) {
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
        // `unique symbol` is a type operator, not `keyof`.
        if (node.operator === SyntaxKind.UniqueKeyword) {
            return new SymbolType();
        }

        return createKeyofType(type);
    }
}
