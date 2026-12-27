import {
    isTemplateLiteralTypeNode,
    isTypeReferenceNode,
    SyntaxKind,
    type ConditionalTypeNode,
    type Node,
    type TypeNode,
} from "typescript/ast";
import { SymbolFlags, type Checker } from "typescript/sync";
import type { NodeParser } from "../NodeParser.js";
import { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { isAssignableTo } from "../Utils/isAssignableTo.js";
import { narrowType } from "../Utils/narrowType.js";
import { UnionType } from "../Type/UnionType.js";
import { NeverType } from "../Type/NeverType.js";
import { getSymbolAtLocation } from "../Utils/checkerCache.js";
import { matchTemplateLiteral, readTemplateParts } from "../Utils/matchTemplateInfer.js";
import { derefType } from "../Utils/derefType.js";
import { LiteralType } from "../Type/LiteralType.js";

class CheckType {
    constructor(
        public parameterName: string,
        public type: BaseType,
    ) {}
}

export class ConditionalTypeNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
    ) {}

    public supportsNode(node: ConditionalTypeNode): boolean {
        return node.kind === SyntaxKind.ConditionalType;
    }

    public createType(node: ConditionalTypeNode, context: Context): BaseType {
        const compareContext = context.withPreservedPromises();
        const checkType = this.childNodeParser.createType(node.checkType, compareContext);
        const extendsType = this.childNodeParser.createType(node.extendsType, compareContext);
        const checkTypeParameterName = this.getTypeParameterName(node.checkType);

        const inferMap = new Map<string, BaseType>();
        const templateMatch = this.templateInferMatcher(node, context);

        // If check-type is not a type parameter then condition is very simple, no type narrowing needed
        if (checkTypeParameterName === null) {
            let result = this.matchesExtends(checkType, extendsType, templateMatch, inferMap, false);
            // `never` matches every type, but it does not bind `infer`. Taking the true branch would leave the
            // inferred name unknown, and every object would match that result.
            if (
                result &&
                inferMap.size === 0 &&
                derefType(checkType) instanceof NeverType &&
                nodeContainsInfer(node.extendsType)
            ) {
                result = false;
            }
            return this.childNodeParser.createType(
                result ? node.trueType : node.falseType,
                this.createSubContext(node, context, undefined, result ? inferMap : new Map<string, BaseType>()),
            );
        }

        // Narrow down check type for both condition branches
        const trueCheckType = narrowType(checkType, (type) =>
            this.matchesExtends(type, extendsType, templateMatch, inferMap, true),
        );
        const falseCheckType = narrowType(checkType, (type) =>
            templateMatch && this.canMatchTemplate(type)
                ? !this.matchTemplateCheck(type, templateMatch, new Map(), true)
                : !isAssignableTo(extendsType, type),
        );

        // Follow the relevant branches and return the results from them
        const results: BaseType[] = [];
        if (!(trueCheckType instanceof NeverType)) {
            const result = this.childNodeParser.createType(
                node.trueType,
                this.createSubContext(node, context, new CheckType(checkTypeParameterName, trueCheckType), inferMap),
            );
            if (result) {
                results.push(result);
            }
        }
        if (!(falseCheckType instanceof NeverType)) {
            const result = this.childNodeParser.createType(
                node.falseType,
                this.createSubContext(node, context, new CheckType(checkTypeParameterName, falseCheckType)),
            );
            if (result) {
                results.push(result);
            }
        }
        return new UnionType(results).normalize();
    }

    /**
     * Returns the type parameter name of the given type node if any.
     *
     * @param node - The type node for which to return the type parameter name.
     * @return The type parameter name or null if specified type node is not a type parameter.
     */
    protected getTypeParameterName(node: TypeNode): string | null {
        if (isTypeReferenceNode(node)) {
            const typeSymbol = getSymbolAtLocation(this.typeChecker, node.typeName)!;
            if (typeSymbol.flags & SymbolFlags.TypeParameter) {
                return typeSymbol.name;
            }
        }
        return null;
    }

    private templateInferMatcher(
        node: ConditionalTypeNode,
        context: Context,
    ): ((text: string) => Map<string, BaseType> | undefined) | undefined {
        if (!isTemplateLiteralTypeNode(node.extendsType)) {
            return undefined;
        }

        const parts = readTemplateParts(node.extendsType, this.childNodeParser, context);
        if (!parts) {
            return undefined;
        }

        return (text) => matchTemplateLiteral(text, parts, this.childNodeParser, context);
    }

    /**
     * String literals are matched against the template, so `infer` can bind a piece of the text. Other check types,
     * such as `string`, `never`, and `any`, keep the ordinary assignability check.
     */
    private matchesExtends(
        checkType: BaseType,
        extendsType: BaseType,
        templateMatch: ((text: string) => Map<string, BaseType> | undefined) | undefined,
        inferMap: Map<string, BaseType>,
        distributiveMember: boolean,
    ): boolean {
        if (templateMatch && this.canMatchTemplate(checkType)) {
            return this.matchTemplateCheck(checkType, templateMatch, inferMap, distributiveMember);
        }
        return isAssignableTo(extendsType, checkType, inferMap);
    }

    private canMatchTemplate(checkType: BaseType): boolean {
        const type = derefType(checkType);
        if (type instanceof LiteralType) {
            return typeof type.getValue() === "string";
        }
        return (
            type instanceof UnionType &&
            type.getTypes().every((member) => {
                const derefed = derefType(member);
                return derefed instanceof LiteralType && typeof derefed.getValue() === "string";
            })
        );
    }

    /**
     * A template conditional only matches string literals. A union matches when every member matches, unless the
     * check type is a naked type parameter and the caller already split the union.
     */
    private matchTemplateCheck(
        checkType: BaseType,
        match: (text: string) => Map<string, BaseType> | undefined,
        inferMap: Map<string, BaseType>,
        distributiveMember: boolean,
    ): boolean {
        const type = derefType(checkType);
        if (type instanceof UnionType && !distributiveMember) {
            return type.getTypes().every((member) => this.matchTemplateCheck(member, match, inferMap, false));
        }
        const value = type instanceof LiteralType ? type.getValue() : undefined;
        if (typeof value !== "string") {
            return false;
        }

        const matched = match(value);
        if (!matched) {
            return false;
        }

        matched.forEach((inferred, key) => {
            const previous = inferMap.get(key);
            inferMap.set(key, previous ? new UnionType([previous, inferred]) : inferred);
        });
        return true;
    }

    /**
     * Creates a sub context for evaluating the sub types of the conditional type. A sub context is needed in case
     * the check-type is a type parameter which is then narrowed down by the extends-type.
     *
     * @param node                   - The reference node for the new context.
     * @param checkType              - An object containing the type parameter name of the check-type, and the narrowed
     *                                 down check type to use for the type parameter in sub parsers.
     * @param inferMap               - A map that links parameter names to their inferred types.
     * @return The created sub context.
     */
    protected createSubContext(
        node: ConditionalTypeNode,
        parentContext: Context,
        checkType?: CheckType,
        inferMap: Map<string, BaseType> = new Map(),
    ): Context {
        const subContext = new Context(node);

        // Newly inferred types take precedence over check and parent types.
        inferMap.forEach((value, key) => {
            subContext.pushParameter(key);
            subContext.pushArgument(value);
        });

        if (checkType !== undefined) {
            // Set new narrowed type for check type parameter
            if (!(checkType.parameterName in inferMap)) {
                subContext.pushParameter(checkType.parameterName);
                subContext.pushArgument(checkType.type);
            }
        }

        // Copy all other type parameters from parent context
        parentContext.getParameters().forEach((parentParameter) => {
            if (parentParameter !== checkType?.parameterName && !(parentParameter in inferMap)) {
                subContext.pushParameter(parentParameter);
                subContext.pushArgument(parentContext.getArgument(parentParameter));
            }
        });

        return subContext;
    }
}

function nodeContainsInfer(node: Node): boolean {
    if (node.kind === SyntaxKind.InferType) {
        return true;
    }

    let found = false;
    node.forEachChild((child) => {
        if (!found && nodeContainsInfer(child)) {
            found = true;
        }
    });
    return found;
}
