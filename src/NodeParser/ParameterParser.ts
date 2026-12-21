import * as ts from "typescript/ast";
import type { Checker } from "typescript/sync";
import type { NodeParser } from "../NodeParser.js";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import type { TypeParser } from "../TypeParser.js";

export class ParameterParser implements SubNodeParser {
    constructor(
        protected childNodeParser: NodeParser,
        protected typeChecker?: Checker,
        protected typeParser?: TypeParser,
    ) {}

    public supportsNode(node: ts.ParameterDeclaration): boolean {
        return node.kind === ts.SyntaxKind.Parameter;
    }
    public createType(node: ts.ParameterDeclaration, context: Context): BaseType {
        if (node.type) {
            return this.childNodeParser.createType(node.type, context);
        }

        // Without a type annotation (e.g. `(value = "text") => ...`) there is no type node to parse,
        // so ask the checker for the inferred type of the parameter instead.
        if (this.typeChecker && this.typeParser) {
            return this.typeParser.createType(this.typeChecker.getTypeAtLocation(node), node, context);
        }

        throw new Error(`Parameter "${node.name.getText()}" has no type annotation and its type cannot be inferred`);
    }
}
