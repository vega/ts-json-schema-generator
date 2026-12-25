import {
    getJSDocCommentsAndTags,
    getJSDocTags,
    isConstructorDeclaration,
    isIndexSignatureDeclaration,
    isInterfaceDeclaration,
    isJSDoc,
    isMethodDeclaration,
    isMethodSignatureDeclaration,
    isParameterDeclaration,
    isParameterPropertyDeclaration,
    isPrivateIdentifier,
    isPropertyDeclaration,
    isPropertySignatureDeclaration,
    isTypeReferenceNode,
    SyntaxKind,
    type BindingName,
    type ClassDeclaration,
    type ClassElement,
    type InterfaceDeclaration,
    type MethodDeclaration,
    type MethodSignatureDeclaration,
    type Node,
    type NodeArray,
    type ParameterPropertyDeclaration,
    type PropertyDeclaration,
    type PropertyName,
    type PropertySignatureDeclaration,
    type TypeElement,
    type TypeNode,
} from "typescript/ast";
import type { Checker } from "typescript/sync";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { AnnotatedType } from "../Type/AnnotatedType.js";
import { AliasType } from "../Type/AliasType.js";
import { ArrayType } from "../Type/ArrayType.js";
import type { BaseType } from "../Type/BaseType.js";
import { DefinitionType } from "../Type/DefinitionType.js";
import type { LiteralType } from "../Type/LiteralType.js";
import { NeverType } from "../Type/NeverType.js";
import { ObjectProperty, ObjectType } from "../Type/ObjectType.js";
import type { ReferenceType } from "../Type/ReferenceType.js";
import type { TypeParser } from "../TypeParser.js";
import { isNodeHidden } from "../Utils/isHidden.js";
import { isPublic, isStatic } from "../Utils/modifiers.js";
import { getKey } from "../Utils/nodeKey.js";
import { getSymbolAtLocation, getTypeAtLocation, getTypesAtLocation } from "../Utils/checkerCache.js";
import { isSymbolKey } from "../Utils/isSymbolKey.js";
import { hasNumericIndex } from "../Utils/hasNumericIndex.js";
import { strip } from "../Utils/String.js";
import { getTypeByKey } from "../Utils/typeKeys.js";
import { FunctionType } from "../Type/FunctionType.js";
import { getNamedArguments, getReturnType } from "./FunctionNodeParser.js";
import { getJsDocText } from "../Utils/jsDocTags.js";

/** Method lookup runs for every lib member, so hidden tags are read from the declaration instead of its symbol. */
function methodHidden(member: MethodDeclaration | MethodSignatureDeclaration): boolean {
    if (getJSDocTags(member).some((tag) => tag.tagName.text === "hidden")) {
        return true;
    }

    return getJSDocCommentsAndTags(member).some((node) => isJSDoc(node) && /(^|\s)@@hidden\b/.test(getJsDocText(node)));
}

function isOptional(
    member: PropertyDeclaration | PropertySignatureDeclaration | ParameterPropertyDeclaration,
): boolean {
    const token = isParameterDeclaration(member) ? member.questionToken : member.postfixToken;
    return token?.kind === SyntaxKind.QuestionToken;
}

export class InterfaceAndClassNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
        protected readonly additionalProperties: boolean,
        protected typeParser: TypeParser,
    ) {}

    public supportsNode(node: InterfaceDeclaration | ClassDeclaration): boolean {
        return node.kind === SyntaxKind.InterfaceDeclaration || node.kind === SyntaxKind.ClassDeclaration;
    }

    public createType(
        node: InterfaceDeclaration | ClassDeclaration,
        context: Context,
        reference?: ReferenceType,
    ): BaseType {
        if (node.typeParameters?.length) {
            node.typeParameters.forEach((typeParam) => {
                const name = typeParam.name.text;
                context.pushParameter(name);

                if (typeParam.defaultType) {
                    const type = this.childNodeParser.createType(typeParam.defaultType, context);
                    context.setDefault(name, type);
                }
            });
        }

        const id = this.getTypeId(node, context);
        if (reference) {
            reference.setId(id);
            reference.setName(id);
            reference.setPropertyResolver((key) => {
                const properties = this.getProperties(node, context, key) ?? [];
                // Inherited members only matter when the member is not declared here.
                const baseTypes = properties.length ? [] : this.getBaseTypes(node, context);

                return getTypeByKey(new ObjectType(id, baseTypes, properties, false), key);
            });
        }

        const properties = this.getProperties(node, context);

        if (properties === undefined) {
            return new NeverType();
        }

        const additionalProperties = this.getAdditionalProperties(node, context);

        // When type only extends Array or ReadonlyArray then create an array type instead of an object type
        if (properties.length === 0 && additionalProperties === false) {
            const arrayItemType = this.getArrayItemType(node);
            if (arrayItemType) {
                return new ArrayType(this.childNodeParser.createType(arrayItemType, context));
            }
        }

        return this.withPropertyNamesAnnotation(
            node,
            context,
            new ObjectType(
                id,
                this.getBaseTypes(node, context),
                properties,
                additionalProperties,
                false,
                hasNumericIndex(node.members, this.childNodeParser, context),
                () => this.getMethods(node, context),
            ),
        );
    }

    /**
     * If specified node extends Array or ReadonlyArray and nothing else then this method returns the
     * array item type. In all other cases null is returned to indicate that the node is not a simple array.
     *
     * @param node - The interface or class to check.
     * @return The array item type if node is an array, null otherwise.
     */
    protected getArrayItemType(node: InterfaceDeclaration | ClassDeclaration): TypeNode | null {
        if (node.heritageClauses && node.heritageClauses.length === 1) {
            const clause = node.heritageClauses[0];
            if (clause.types.length === 1) {
                const type = clause.types[0];
                const symbol = getSymbolAtLocation(
                    this.typeChecker,
                    isTypeReferenceNode(type) ? type.typeName : type.expression,
                );
                if (symbol && (symbol.name === "Array" || symbol.name === "ReadonlyArray")) {
                    const typeArguments = type.typeArguments;
                    if (typeArguments?.length === 1) {
                        return typeArguments[0];
                    }
                }
            }
        }
        return null;
    }

    protected getBaseTypes(node: InterfaceDeclaration | ClassDeclaration, context: Context): BaseType[] {
        if (!node.heritageClauses) {
            return [];
        }

        return node.heritageClauses.flatMap((baseType) =>
            baseType.types.map((expression) => this.childNodeParser.createType(expression, context)),
        );
    }

    /**
     * @param key - Creates only the property with this name, which works while the node is still being created.
     */
    protected getProperties(
        node: InterfaceDeclaration | ClassDeclaration,
        context: Context,
        key?: LiteralType,
    ): ObjectProperty[] | undefined {
        let hasRequiredNever = false;

        type Member = PropertyDeclaration | PropertySignatureDeclaration | ParameterPropertyDeclaration;

        const selectedMembers = (node.members as NodeArray<TypeElement | ClassElement>)
            .reduce((members, member) => {
                if (isConstructorDeclaration(member)) {
                    const params = member.parameters.filter((param) =>
                        isParameterPropertyDeclaration(param, param.parent),
                    );
                    members.push(...params);
                } else if (isPropertySignatureDeclaration(member) || isPropertyDeclaration(member)) {
                    members.push(member);
                }
                return members;
            }, [] as Member[])
            .filter((member) => isPublic(member) && !isStatic(member) && !isNodeHidden(member))
            .filter((member) => !isPrivateIdentifier(member.name))
            .filter((member) => !isSymbolKey(this.getPropertyName(member.name)))
            .filter((member) => !key || strip(this.getPropertyName(member.name)) === key.getValue());

        // The type of every member without a type annotation is needed, so they are looked up with one request.
        getTypesAtLocation(
            this.typeChecker,
            selectedMembers.filter((member) => member.type === undefined && member.initializer !== undefined),
        );

        const properties = selectedMembers
            .reduce<ObjectProperty[]>((entries, member) => {
                let memberType: BaseType | undefined;

                if (member.type !== undefined) {
                    memberType = this.childNodeParser.createType(member.type, context);
                } else if (member.initializer !== undefined) {
                    // Use the type checker if the member has no explicit type
                    // Ignore members without an initializer. They have no useful type.
                    memberType = this.typeParser.createType(
                        getTypeAtLocation(this.typeChecker, member),
                        member,
                        context,
                    );
                }

                if (memberType !== undefined) {
                    entries.push(
                        new ObjectProperty(this.getPropertyName(member.name), memberType, !isOptional(member)),
                    );
                }

                return entries;
            }, [])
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

    /**
     * Methods stay out of the schema. Indexed access still needs the function, so `ReturnType<Foo["method"]>`
     * can read the return type. Assignability only needs the method name when the other side stored a return type.
     */
    protected getMethods(node: InterfaceDeclaration | ClassDeclaration, context: Context): ObjectProperty[] {
        return (node.members as readonly (TypeElement | ClassElement)[])
            .filter(
                (member): member is MethodDeclaration | MethodSignatureDeclaration =>
                    isMethodDeclaration(member) || isMethodSignatureDeclaration(member),
            )
            .filter((member) => isPublic(member) && !isStatic(member) && !methodHidden(member))
            .filter((member) => member.name !== undefined && !isPrivateIdentifier(member.name))
            .filter((member) => !isSymbolKey(this.getPropertyName(member.name)))
            .map((member) => {
                const name = this.getPropertyName(member.name);
                const optional = "postfixToken" in member && member.postfixToken?.kind === SyntaxKind.QuestionToken;
                return new ObjectProperty(
                    name,
                    new FunctionType(
                        member,
                        () => getNamedArguments(this.childNodeParser, member, context),
                        () => getReturnType(this.childNodeParser, member, context),
                    ),
                    !optional,
                );
            });
    }

    protected getAdditionalProperties(
        node: InterfaceDeclaration | ClassDeclaration,
        context: Context,
    ): BaseType | boolean {
        const indexSignature = (node.members as readonly Node[]).find(isIndexSignatureDeclaration);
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
    protected withPropertyNamesAnnotation(
        node: InterfaceDeclaration | ClassDeclaration,
        context: Context,
        objectType: ObjectType,
    ): BaseType {
        const indexSignature = (node.members as readonly Node[]).find(isIndexSignatureDeclaration);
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
        const nodeType = isInterfaceDeclaration(node) ? "interface" : "class";
        return `${nodeType}-${getKey(node, context)}`;
    }

    protected getPropertyName(propertyName: PropertyName | BindingName): string {
        if (propertyName.kind === SyntaxKind.ComputedPropertyName) {
            const symbol = getSymbolAtLocation(this.typeChecker, propertyName);
            if (symbol) {
                return symbol.name;
            }
        }
        return propertyName.getText();
    }
}
