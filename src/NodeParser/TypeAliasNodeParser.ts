import { isTypeLiteralNode, SyntaxKind, type TypeAliasDeclaration } from "typescript/ast";
import type { Checker } from "typescript/sync";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { AliasType } from "../Type/AliasType.js";
import type { BaseType } from "../Type/BaseType.js";
import { NeverType } from "../Type/NeverType.js";
import type { ReferenceType } from "../Type/ReferenceType.js";
import { getKey } from "../Utils/nodeKey.js";
import { getIndexType, getTypeByKey, getTypeKeys } from "../Utils/typeKeys.js";

export class TypeAliasNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
    ) {}

    public supportsNode(node: TypeAliasDeclaration): boolean {
        return node.kind === SyntaxKind.TypeAliasDeclaration;
    }

    public createType(node: TypeAliasDeclaration, context: Context, reference?: ReferenceType): BaseType {
        // A default type argument can refer back to this declaration.
        const id = this.getTypeId(node, context);
        reference?.setId(id);
        reference?.setName(this.getTypeName(node, context));

        if (node.typeParameters?.length) {
            for (const typeParam of node.typeParameters) {
                const name = typeParam.name.text;
                context.pushParameter(name);

                if (typeParam.defaultType) {
                    const type = this.childNodeParser.createType(typeParam.defaultType, context);
                    context.setDefault(name, type);
                }
            }
        }

        // A type literal has a reference of its own, and creating it again while it is being created gives that
        // reference instead of parsing the members a second time.
        if (reference && isTypeLiteralNode(node.type)) {
            reference.setKeyResolver(() => {
                const literal = this.childNodeParser.createType(node.type, context);
                return { keys: getTypeKeys(literal), indexType: getIndexType(literal) };
            });
            reference.setPropertyResolver((key) =>
                getTypeByKey(this.childNodeParser.createType(node.type, context), key),
            );
        }

        const type = this.childNodeParser.createType(node.type, context);
        if (type instanceof NeverType) {
            return new NeverType();
        }
        return new AliasType(id, type);
    }

    protected getTypeId(node: TypeAliasDeclaration, context: Context): string {
        return `alias-${getKey(node, context)}`;
    }

    protected getTypeName(node: TypeAliasDeclaration, context: Context): string {
        const argumentIds = context.getArguments().map((arg) => arg?.getName());
        const fullName = node.name.getText();

        return argumentIds.length ? `${fullName}<${argumentIds.join(",")}>` : fullName;
    }
}
