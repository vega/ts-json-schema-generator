import * as ts from "typescript/ast";
import type { Checker } from "typescript/sync";
import { LogicError } from "./Error/Errors.js";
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
        protected expose: "all" | "none" | "export",
        protected jsDoc: "none" | "extended" | "basic",
    ) {}

    public supportsNode(node: ts.Node): boolean {
        return this.subNodeParser.supportsNode(node);
    }

    public createType(node: ts.Node, context: Context, reference?: ReferenceType): BaseType {
        const baseType = this.subNodeParser.createType(node, context, reference);

        if (!this.isExportNode(node)) {
            return baseType;
        }

        return new DefinitionType(this.getDefinitionName(node, context), baseType);
    }

    protected isExportNode(node: ts.Node): boolean {
        if (this.expose === "all") {
            return node.kind !== ts.SyntaxKind.TypeLiteral;
        } else if (this.expose === "none") {
            return false;
        } else if (!isExported(node)) {
            return false;
        }

        return this.jsDoc === "none" || !hasJsDocTag(node, "internal");
    }

    protected getDefinitionName(node: ts.Node, context: Context): string {
        let fullName = getLocalFullName(node);
        if (fullName === undefined) {
            const symbol = symbolAtNode(node);
            if (!symbol) {
                throw new LogicError(node, "Could not find the symbol of the declaration");
            }
            fullName = getFullyQualifiedName(this.typeChecker, symbol).replace(/^".*"\./, "");
        }
        const argumentIds = context.getArguments().map((arg) => arg?.getName());

        return argumentIds.length ? `${fullName}<${argumentIds.join(",")}>` : fullName;
    }
}
