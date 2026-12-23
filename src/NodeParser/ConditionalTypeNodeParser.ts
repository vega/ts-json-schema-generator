import { isTypeReferenceNode, SyntaxKind, type ConditionalTypeNode, type TypeNode } from "typescript/ast";
import { SymbolFlags, type Checker } from "typescript/sync";
import type { NodeParser } from "../NodeParser.js";
import { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { EnumType } from "../Type/EnumType.js";
import { NeverType } from "../Type/NeverType.js";
import { UnionType } from "../Type/UnionType.js";
import { derefType } from "../Utils/derefType.js";
import { isAssignableTo } from "../Utils/isAssignableTo.js";
import { narrowType } from "../Utils/narrowType.js";
import { getSymbolAtLocation } from "../Utils/checkerCache.js";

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
        const checkType = this.childNodeParser.createType(node.checkType, context);
        const extendsType = this.childNodeParser.createType(node.extendsType, context);
        const checkTypeParameterName = this.getTypeParameterName(node.checkType);

        const inferMap = new Map<string, BaseType>();

        // If check-type is not a type parameter then condition is very simple, no type narrowing needed
        if (checkTypeParameterName === null) {
            const result = isAssignableTo(extendsType, checkType, inferMap);
            return this.childNodeParser.createType(
                result ? node.trueType : node.falseType,
                this.createSubContext(node, context, undefined, result ? inferMap : new Map<string, BaseType>()),
            );
        }

        // Narrow down check type for both condition branches
        const trueCheckType = narrowType(checkType, (type) => isAssignableTo(extendsType, type, inferMap));
        const falseCheckType = narrowType(checkType, (type) => !isAssignableTo(extendsType, type));

        // Follow the relevant branches and return the results from them
        const results: BaseType[] = [];
        if (!(trueCheckType instanceof NeverType)) {
            this.evaluateBranch(
                node,
                node.trueType,
                context,
                checkTypeParameterName,
                trueCheckType,
                extendsType,
                true,
                results,
            );
        }
        if (!(falseCheckType instanceof NeverType)) {
            this.evaluateBranch(
                node,
                node.falseType,
                context,
                checkTypeParameterName,
                falseCheckType,
                extendsType,
                false,
                results,
            );
        }
        return results.length === 0 ? new NeverType() : new UnionType(results).normalize();
    }

    protected evaluateBranch(
        node: ts.ConditionalTypeNode,
        branchType: ts.TypeNode,
        context: Context,
        checkTypeParameterName: string,
        narrowedCheckType: BaseType,
        extendsType: BaseType,
        isTrueBranch: boolean,
        results: BaseType[],
    ): void {
        const derefed = derefType(narrowedCheckType);
        const isIdentityBranch = this.getTypeParameterName(branchType) === checkTypeParameterName;

        // Distribute over union/enum members when the branch transforms the type parameter.
        // Identity branches (`T`) preserve definition wrappers, and nested conditionals manage
        // their own true-before-false narrowing order.
        if (
            !isIdentityBranch &&
            !ts.isConditionalTypeNode(branchType) &&
            (derefed instanceof UnionType || derefed instanceof EnumType)
        ) {
            for (const member of derefed.getTypes()) {
                this.evaluateBranch(
                    node,
                    branchType,
                    context,
                    checkTypeParameterName,
                    member,
                    extendsType,
                    isTrueBranch,
                    results,
                );
            }
            return;
        }

        const branchInferMap = new Map<string, BaseType>();
        if (isTrueBranch) {
            isAssignableTo(extendsType, derefType(narrowedCheckType), branchInferMap);
        }

        const result = this.childNodeParser.createType(
            branchType,
            this.createSubContext(
                node,
                context,
                new CheckType(checkTypeParameterName, narrowedCheckType),
                branchInferMap,
            ),
        );
        if (result && !(result instanceof NeverType)) {
            results.push(result);
        }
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
