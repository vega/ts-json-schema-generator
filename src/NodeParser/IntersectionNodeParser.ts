import { SyntaxKind, type IntersectionTypeNode } from "typescript/ast";
import type { Checker } from "typescript/sync";
import type { Context, NodeParser } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import { AliasType } from "../Type/AliasType.js";
import { AnnotatedType } from "../Type/AnnotatedType.js";
import type { BaseType } from "../Type/BaseType.js";
import { DefinitionType } from "../Type/DefinitionType.js";
import { IntersectionType } from "../Type/IntersectionType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { NeverType } from "../Type/NeverType.js";
import { NullType } from "../Type/NullType.js";
import { ObjectType } from "../Type/ObjectType.js";
import { PrimitiveType } from "../Type/PrimitiveType.js";
import { StringType } from "../Type/StringType.js";
import { UndefinedType } from "../Type/UndefinedType.js";
import { UnionType } from "../Type/UnionType.js";
import { UnknownType } from "../Type/UnknownType.js";
import { derefType } from "../Utils/derefType.js";
import { uniqueTypeArray } from "../Utils/uniqueTypeArray.js";

export class IntersectionNodeParser implements SubNodeParser {
    public constructor(
        protected typeChecker: Checker,
        protected childNodeParser: NodeParser,
    ) {}

    public supportsNode(node: IntersectionTypeNode): boolean {
        return node.kind === SyntaxKind.IntersectionType;
    }

    public createType(node: IntersectionTypeNode, context: Context): BaseType {
        return createIntersectionType(node.types.map((subnode) => this.childNodeParser.createType(subnode, context)));
    }
}

export function createIntersectionType(types: BaseType[]): BaseType {
    // if any type is never, the intersection type resolves to never
    if (types.filter((t) => t instanceof NeverType).length) {
        return new NeverType();
    }

    // unknown & T is T. Keeping unknown would allow extra properties on closed objects.
    types = types.filter((type) => !isNeutralUnknown(type));
    if (!types.length) {
        return new UnknownType();
    }

    // handle autocomplete hacks like `string & {}`
    if (types.length === 2 && types.some((t) => isEmptyObject(t))) {
        if (types.some((t) => t instanceof StringType)) {
            return new StringType(true);
        }
    }

    return translate(types);
}

function isNeutralUnknown(type: BaseType): boolean {
    if (type instanceof AliasType || type instanceof DefinitionType) {
        return isNeutralUnknown(type.getType());
    }
    if (type instanceof AnnotatedType) {
        // A description alone doesn't constrain values, but e.g. @pattern does.
        return (
            Object.keys(type.getAnnotations()).every((key) => key === "description" || key === "title") &&
            isNeutralUnknown(type.getType())
        );
    }
    return type instanceof UnknownType && !type.erroredSource;
}

function isEmptyObject(x: BaseType) {
    const t = derefType(x);
    return (
        t instanceof ObjectType && !t.getAdditionalProperties() && !t.getProperties().length && !t.getBaseTypes().length
    );
}

function derefAndFlattenUnions(type: BaseType): BaseType[] {
    const derefed = derefType(type);
    return derefed instanceof UnionType
        ? derefed.getTypes().reduce((result: BaseType[], derefedType: BaseType) => {
              result.push(...derefAndFlattenUnions(derefedType));
              return result;
          }, [])
        : [type];
}

/**
 * Translates the given intersection type into a union type if necessary so `A & (B | C)` becomes
 * `(A & B) | (A & C)`. If no translation is needed then the original intersection type is returned.
 */
export function translate(types: BaseType[]): BaseType {
    types = uniqueTypeArray(types);

    if (types.length === 1) {
        return types[0];
    }

    const unions = types.map(derefAndFlattenUnions);
    const result: BaseType[] = [];

    function process(i: number, t: BaseType[] = []) {
        for (const type of unions[i]) {
            let currentTypes = [...t, type];
            if (i < unions.length - 1) {
                process(i + 1, currentTypes);
            } else {
                currentTypes = uniqueTypeArray(currentTypes);

                if (
                    currentTypes.length > 1 &&
                    currentTypes.some((c) => c instanceof UndefinedType || c instanceof NullType)
                ) {
                    // null or undefined intersected with anything else is never -> ignore
                    continue;
                }

                // `T & {}` is `T`
                const nonEmptyTypes = currentTypes.filter((c) => !isEmptyObject(c));
                if (nonEmptyTypes.length) {
                    currentTypes = nonEmptyTypes;
                }

                const primitives = currentTypes.filter((c) => c instanceof PrimitiveType);
                if (currentTypes.filter((c) => c instanceof LiteralType).length > 1) {
                    // different literals -> never -> ignore
                } else if (primitives.length === 1) {
                    result.push(primitives[0]);
                } else if (primitives.length > 1) {
                    // conflict -> ignore
                } else if (currentTypes.length === 1) {
                    result.push(currentTypes[0]);
                } else {
                    result.push(new IntersectionType(currentTypes));
                }
            }
        }
    }

    process(0);

    if (result.length === 1) {
        return result[0];
    }

    if (result.length > 1) {
        return new UnionType(result);
    }

    return new NeverType();
}
