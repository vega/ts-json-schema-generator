import * as ts from "typescript/ast";
import type { Checker } from "typescript/sync";
import type { Context } from "./NodeParser.js";
import type { SubNodeParser } from "./SubNodeParser.js";
import type { BaseType } from "./Type/BaseType.js";
import { DefinitionType } from "./Type/DefinitionType.js";
import type { ReferenceType } from "./Type/ReferenceType.js";
import { hasJsDocTag } from "./Utils/hasJsDocTag.js";
import { isExported } from "./Utils/isExported.js";
import { symbolAtNode } from "./Utils/symbolAtNode.js";
import { getFullyQualifiedName } from "./Utils/checkerCache.js";
import { getLocalFullName } from "./Utils/getLocalFullName.js";

export class ExposeNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected subNodeParser: SubNodeParser,
        protected expose: "all" | "none" | "export" | string[],
        protected jsDoc: "none" | "extended" | "basic",
    ) {}

    public supportsNode(node: ts.Node): boolean {
        return this.subNodeParser.supportsNode(node);
    }

    public createType(node: ts.Node, context: Context, reference?: ReferenceType): BaseType {
        const baseType = this.subNodeParser.createType(node, context, reference);

        if (!this.isExportNode(node, context)) {
            return baseType;
        }

        return new DefinitionType(this.getDefinitionName(node, context), baseType);
    }

    protected isExportNode(node: ts.Node, context: Context): boolean {
        if (this.expose === "all") {
            return node.kind !== ts.SyntaxKind.TypeLiteral;
        } else if (this.expose === "none") {
            return false;
        } else if (Array.isArray(this.expose)) {
            if (node.kind === ts.SyntaxKind.TypeLiteral) {
                return false;
            }
            const names = this.getNodeNames(node, context);
            if (!names) {
                return false;
            }
            return this.expose.includes(names.fullName) || this.expose.includes(names.definitionName);
        } else if (!isExported(node)) {
            return false;
        }

        return this.jsDoc === "none" || !hasJsDocTag(node, "internal");
    }

    protected getNodeNames(node: ts.Node, context: Context): { fullName: string; definitionName: string } | undefined {
        const localName = getLocalFullName(node);
        const sym = localName ? undefined : symbolAtNode(node);
        if (!localName && !sym) {
            return undefined;
        }
        const fullName = localName ?? getFullyQualifiedName(this.typeChecker, sym!).replace(/^".*"\./, "");
        const argumentIds = context.getArguments().map((arg) => arg?.getName());
        const definitionName = argumentIds.length ? `${fullName}<${argumentIds.join(",")}>` : fullName;
        return { fullName, definitionName };
    }

    protected getDefinitionName(node: ts.Node, context: Context): string {
        return this.getNodeNames(node, context)!.definitionName;
    }
}
