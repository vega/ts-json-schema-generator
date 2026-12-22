import {
    isComputedPropertyName,
    isIndexSignatureDeclaration,
    isMethodSignatureDeclaration,
    isPropertySignatureDeclaration,
    SyntaxKind,
    type MethodSignatureDeclaration,
    type Node,
    type PropertyName,
    type PropertySignatureDeclaration,
    type TypeLiteralNode,
} from "typescript/ast";
import type { Checker } from "typescript/sync";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { AnnotatedType } from "../Type/AnnotatedType.js";
import { AliasType } from "../Type/AliasType.js";
import type { BaseType } from "../Type/BaseType.js";
import { DefinitionType } from "../Type/DefinitionType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { NeverType } from "../Type/NeverType.js";
import { ObjectProperty, ObjectType } from "../Type/ObjectType.js";
import type { ReferenceType } from "../Type/ReferenceType.js";
import { isNodeHidden } from "../Utils/isHidden.js";
import { isSymbolKey } from "../Utils/isSymbolKey.js";
import { hasNumericIndex } from "../Utils/hasNumericIndex.js";
import { getKey } from "../Utils/nodeKey.js";
import { getSymbolAtLocation } from "../Utils/checkerCache.js";
import { strip } from "../Utils/String.js";
import { getTypeByKey } from "../Utils/typeKeys.js";

export class TypeLiteralNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
        protected readonly additionalProperties: boolean,
    ) {}

    public supportsNode(node: TypeLiteralNode): boolean {
        return node.kind === SyntaxKind.TypeLiteral;
    }
    public createType(node: TypeLiteralNode, context: Context, reference?: ReferenceType): BaseType {
        const id = this.getTypeId(node, context);
        if (reference) {
            reference.setId(id);
            reference.setName(id);
            reference.setPropertyResolver((key) =>
                getTypeByKey(new ObjectType(id, [], this.getProperties(node, context, key) ?? [], false), key),
            );
            reference.setKeyResolver(() =>
                node.members
                    .filter(
                        (element): element is PropertySignatureDeclaration | MethodSignatureDeclaration =>
                            isPropertySignatureDeclaration(element) || isMethodSignatureDeclaration(element),
                    )
                    .filter((propertyNode) => !isNodeHidden(propertyNode))
                    .filter((propertyNode) => !isSymbolKey(this.getPropertyName(propertyNode.name)))
                    .map((propertyNode) => new LiteralType(strip(this.getPropertyName(propertyNode.name)))),
            );
        }

        const properties = this.getProperties(node, context);

        if (properties === undefined) {
            return new NeverType();
        }

        return this.withPropertyNamesAnnotation(
            node,
            context,
            new ObjectType(
                id,
                [],
                properties,
                this.getAdditionalProperties(node, context),
                false,
                hasNumericIndex(node.members, this.childNodeParser, context),
            ),
        );
    }

    /**
     * @param key - Creates only the property with this name, which works while the node is still being created.
     */
    protected getProperties(node: TypeLiteralNode, context: Context, key?: LiteralType): ObjectProperty[] | undefined {
        let hasRequiredNever = false;

        const properties = node.members
            .filter(
                (element): element is PropertySignatureDeclaration | MethodSignatureDeclaration =>
                    isPropertySignatureDeclaration(element) || isMethodSignatureDeclaration(element),
            )
            .filter((propertyNode) => !isNodeHidden(propertyNode))
            .filter((propertyNode) => !isSymbolKey(this.getPropertyName(propertyNode.name)))
            .filter((propertyNode) => !key || strip(this.getPropertyName(propertyNode.name)) === key.getValue())
            .map(
                (propertyNode) =>
                    new ObjectProperty(
                        this.getPropertyName(propertyNode.name),
                        this.childNodeParser.createType(propertyNode.type!, context),
                        propertyNode.postfixToken?.kind !== SyntaxKind.QuestionToken,
                    ),
            )
            .filter((prop) => {
                const type = prop.getType();
                if (prop.isRequired() && type instanceof NeverType) {
                    hasRequiredNever = true;
                }
                return !(type instanceof NeverType);
            });

        if (hasRequiredNever) {
            return undefined;
        }

        return properties;
    }

    protected getAdditionalProperties(node: TypeLiteralNode, context: Context): BaseType | boolean {
        const indexSignature = node.members.find(isIndexSignatureDeclaration);
        if (!indexSignature) {
            return this.additionalProperties;
        }

        return this.childNodeParser.createType(indexSignature.type!, context);
    }

    /**
     * Annotations on the index signature key type (e.g. a `@pattern` tag on a
     * string type alias) become a `propertyNames` keyword on the object schema,
     * mirroring how annotated mapped type keys are handled.
     */
    protected withPropertyNamesAnnotation(node: TypeLiteralNode, context: Context, objectType: ObjectType): BaseType {
        const indexSignature = node.members.find(isIndexSignatureDeclaration);
        const keyType = indexSignature?.parameters[0]?.type;

        if (keyType) {
            let keyResult: BaseType | undefined = this.childNodeParser.createType(keyType, context);
            // Unwrap alias and definition wrappers while keeping annotated types intact.
            while (keyResult instanceof AliasType || keyResult instanceof DefinitionType) {
                keyResult = keyResult.getType();
            }

            const annotations = keyResult instanceof AnnotatedType ? keyResult.getAnnotations() : undefined;

            if (annotations && Object.keys(annotations).length > 0) {
                return new AnnotatedType(objectType, { propertyNames: annotations }, false);
            }
        }

        return objectType;
    }

    protected getTypeId(node: Node, context: Context): string {
        return `structure-${getKey(node, context)}`;
    }

    protected getPropertyName(propertyName: PropertyName): string {
        if (propertyName.kind === SyntaxKind.ComputedPropertyName) {
            const symbol = getSymbolAtLocation(this.typeChecker, propertyName);

            if (symbol) {
                return symbol.name;
            }
        }

        // Nodes created with the factory or by `typeToTypeNode` have no source text.
        if (propertyName.pos === -1 && !isComputedPropertyName(propertyName)) {
            return propertyName.text;
        }
        return propertyName.getText();
    }
}
