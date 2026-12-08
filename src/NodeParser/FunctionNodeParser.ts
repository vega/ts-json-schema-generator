import * as ts from "typescript/ast";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { FunctionType } from "../Type/FunctionType.js";
import type { FunctionOptions } from "../Config.js";
import { BooleanType } from "../Type/BooleanType.js";
import { NeverType } from "../Type/NeverType.js";
import { DefinitionType } from "../Type/DefinitionType.js";
import { VoidType } from "../Type/VoidType.js";
import type { Context, NodeParser } from "../NodeParser.js";
import { ObjectProperty, ObjectType } from "../Type/ObjectType.js";
import { getKey } from "../Utils/nodeKey.js";
import { InferType } from "../Type/InferType.js";

export class FunctionNodeParser implements SubNodeParser {
    constructor(
        protected childNodeParser: NodeParser,
        protected functions: FunctionOptions,
    ) {}

    public supportsNode(node: ts.Node): boolean {
        return (
            node.kind === ts.SyntaxKind.FunctionType ||
            node.kind === ts.SyntaxKind.FunctionExpression ||
            node.kind === ts.SyntaxKind.ArrowFunction ||
            node.kind === ts.SyntaxKind.FunctionDeclaration ||
            node.kind === ts.SyntaxKind.MethodSignature
        );
    }

    public createType(
        node:
            | ts.FunctionTypeNode
            | ts.FunctionExpression
            | ts.FunctionDeclaration
            | ts.ArrowFunction
            | ts.MethodSignatureDeclaration,
        context: Context,
    ): BaseType {
        if (this.functions === "hide") {
            return new NeverType();
        }

        const name = getTypeName(node);
        const func = new FunctionType(node, getNamedArguments(this.childNodeParser, node, context), () =>
            getReturnType(this.childNodeParser, node, context),
        );

        return name ? new DefinitionType(name, func) : func;
    }
}

export function getNamedArguments(
    childNodeParser: NodeParser,
    node:
        | ts.FunctionTypeNode
        | ts.FunctionExpression
        | ts.FunctionDeclaration
        | ts.ArrowFunction
        | ts.MethodSignatureDeclaration
        | ts.ConstructorTypeNode,
    context: Context,
) {
    if (node.parameters.length === 0) {
        return undefined;
    }

    // Special case for when function signature is (...args: infer T)
    if (node.parameters.length === 1) {
        const parameterType = childNodeParser.createType(node.parameters[0], context);
        if (parameterType instanceof InferType) return parameterType as typeof parameterType & ObjectType;
    }

    const parameterTypes = node.parameters.map((parameter) => {
        return childNodeParser.createType(parameter, context);
    });

    return new ObjectType(
        `object-${getKey(node, context)}`,
        [],
        parameterTypes.map((parameterType, index) => {
            // If it's missing a questionToken but has an initializer we can consider the property as not required
            const required = node.parameters[index].questionToken ? false : !node.parameters[index].initializer;

            return new ObjectProperty(node.parameters[index].name.getText(), parameterType, required);
        }),
        false,
    );
}

export function getReturnType(
    childNodeParser: NodeParser,
    node:
        | ts.FunctionTypeNode
        | ts.FunctionExpression
        | ts.FunctionDeclaration
        | ts.ArrowFunction
        | ts.MethodSignatureDeclaration
        | ts.ConstructorTypeNode,
    context: Context,
): BaseType | undefined {
    if (!node.type) {
        return undefined;
    }
    // Type predicates (`value is T` / `asserts value is T` / `asserts value`)
    // are compile-time-only constructs. At runtime, type guards return boolean
    // and assertion functions return void.
    if (ts.isTypePredicateNode(node.type)) {
        return node.type.assertsModifier ? new VoidType() : new BooleanType();
    }
    return childNodeParser.createType(node.type, context);
}

export function getTypeName(
    node:
        | ts.FunctionTypeNode
        | ts.FunctionExpression
        | ts.FunctionDeclaration
        | ts.ArrowFunction
        | ts.MethodSignatureDeclaration
        | ts.ConstructorTypeNode,
): string | undefined {
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionTypeNode(node)) {
        const parent = node.parent;
        if (ts.isVariableDeclaration(parent)) {
            return parent.name.getText();
        }
    }
    if (ts.isFunctionDeclaration(node)) {
        return node.name?.getText();
    }
    return undefined;
}
