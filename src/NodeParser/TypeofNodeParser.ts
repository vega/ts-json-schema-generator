import * as ts from "typescript/ast";
import { SymbolFlags, type Checker } from "typescript/sync";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { ObjectType, ObjectProperty } from "../Type/ObjectType.js";
import type { ReferenceType } from "../Type/ReferenceType.js";
import { getKey } from "../Utils/nodeKey.js";
import { LiteralType } from "../Type/LiteralType.js";
import { NeverType } from "../Type/NeverType.js";
import { FunctionType } from "../Type/FunctionType.js";
import { getNamedArguments, getReturnType } from "./FunctionNodeParser.js";
import { LogicError } from "../Error/Errors.js";
import { getValueDeclaration } from "../Utils/symbolDeclarations.js";
import { getAliasedSymbol, getSymbolAtLocation, getTypeAtLocation } from "../Utils/checkerCache.js";
import type { TypeParser } from "../TypeParser.js";

export class TypeofNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
        protected typeParser?: TypeParser,
    ) {}

    public supportsNode(node: ts.TypeQueryNode): boolean {
        return node.kind === ts.SyntaxKind.TypeQuery;
    }

    public createType(node: ts.TypeQueryNode, context: Context, reference?: ReferenceType): BaseType {
        let symbol = getSymbolAtLocation(this.typeChecker, node.exprName)!;
        if (symbol.flags & SymbolFlags.Alias) {
            symbol = getAliasedSymbol(this.typeChecker, symbol);
        }

        const valueDec = getValueDeclaration(symbol);
        if (!valueDec) {
            if (symbol.name === "globalThis") {
                // avoids crashes on globalThis but we really shoulodn't try to make a schema for globalThis
                return new NeverType();
            }

            // The binding of `import source` is not declared as a value, but the type checker knows its type.
            if (this.typeParser) {
                return this.typeParser.createType(getTypeAtLocation(this.typeChecker, node.exprName), node, context);
            }

            throw new LogicError(node, `No value declaration found for symbol "${symbol.name}"`);
        }

        if (ts.isEnumDeclaration(valueDec)) {
            return createObjectFromEnum(this.childNodeParser, valueDec, context, reference);
        }

        if (
            ts.isVariableDeclaration(valueDec) ||
            ts.isPropertySignatureDeclaration(valueDec) ||
            ts.isPropertyDeclaration(valueDec)
        ) {
            let initializer: ts.Expression | undefined;
            if (valueDec.type) {
                return this.childNodeParser.createType(valueDec.type, context);
            }

            if ((initializer = (valueDec as ts.VariableDeclaration | ts.PropertyDeclaration)?.initializer)) {
                return this.childNodeParser.createType(initializer, context);
            }
        }

        if (ts.isClassDeclaration(valueDec)) {
            return this.childNodeParser.createType(valueDec, context);
        }

        if (ts.isPropertyAssignment(valueDec)) {
            return this.childNodeParser.createType(valueDec.initializer, context);
        }

        if (
            ts.isFunctionDeclaration(valueDec) ||
            ts.isMethodSignatureDeclaration(valueDec) ||
            ts.isMethodDeclaration(valueDec)
        ) {
            return new FunctionType(valueDec, getNamedArguments(this.childNodeParser, valueDec, context), () =>
                getReturnType(this.childNodeParser, valueDec, context),
            );
        }

        throw new LogicError(valueDec, `Invalid type query for this declaration. (ts.SyntaxKind = ${valueDec.kind})`);
    }
}

export function createObjectFromEnum(
    childNodeParser: NodeParser,
    node: ts.EnumDeclaration,
    context: Context,
    reference?: ReferenceType,
): ObjectType {
    const id = `typeof-enum-${getKey(node, context)}`;
    if (reference) {
        reference.setId(id);
        reference.setName(id);
    }

    let type: BaseType | null = null;
    const properties = node.members.map((member) => {
        const name = member.name.getText();

        if (member.initializer) {
            type = childNodeParser.createType(member.initializer, context);
        } else if (type === null) {
            type = new LiteralType(0);
        } else if (type instanceof LiteralType && typeof type.getValue() === "number") {
            type = new LiteralType(+type.getValue() + 1);
        } else {
            throw new LogicError(member.name, `Enum initializer missing for "${name}"`);
        }

        return new ObjectProperty(name, type, true);
    });

    return new ObjectType(id, [], properties, false);
}
