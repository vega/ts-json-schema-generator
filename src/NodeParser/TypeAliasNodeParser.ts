import * as ts from "typescript/ast";
import type { Checker } from "typescript/sync";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { AliasType } from "../Type/AliasType.js";
import type { BaseType } from "../Type/BaseType.js";
import { NeverType } from "../Type/NeverType.js";
import type { ReferenceType } from "../Type/ReferenceType.js";
import { getKey } from "../Utils/nodeKey.js";

export class TypeAliasNodeParser implements SubNodeParser {
    private readonly declarationsByName = new Map<string, Map<ts.TypeAliasDeclaration, number>>();

    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
    ) {}

    public supportsNode(node: ts.TypeAliasDeclaration): boolean {
        return node.kind === ts.SyntaxKind.TypeAliasDeclaration;
    }

    public createType(node: ts.TypeAliasDeclaration, context: Context, reference?: ReferenceType): BaseType {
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

        const id = this.getTypeId(node, context);
        const name = this.getTypeName(node, context);
        if (reference) {
            reference.setId(id);
            reference.setName(name);
        }

        const type = this.childNodeParser.createType(node.type, context);
        if (type instanceof NeverType) {
            return new NeverType();
        }
        return new AliasType(id, type, name);
    }

    protected getTypeId(node: ts.TypeAliasDeclaration, context: Context): string {
        return `alias-${getKey(node, context)}`;
    }

    protected getTypeName(node: ts.TypeAliasDeclaration, context: Context): string {
        // Private aliases in different modules can share a name. Keep the suffix
        // tied to the declaration across instantiations and recursive references.
        const name = node.name.text;
        let declarations = this.declarationsByName.get(name);
        if (!declarations) {
            declarations = new Map();
            this.declarationsByName.set(name, declarations);
        }
        const ordinal = declarations.get(node) ?? declarations.size + 1;
        declarations.set(node, ordinal);

        const fullName = ordinal === 1 ? name : `${name}@${ordinal}`;
        const argumentNames = context.getArguments().map((arg) => arg?.getName());

        return argumentNames.length ? `${fullName}<${argumentNames.join(",")}>` : fullName;
    }
}
