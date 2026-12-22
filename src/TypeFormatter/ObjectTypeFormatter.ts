import type { Definition } from "../Schema/Definition.js";
import type { SubTypeFormatter } from "../SubTypeFormatter.js";
import { AnyType } from "../Type/AnyType.js";
import { SymbolType } from "../Type/SymbolType.js";
import { BaseType } from "../Type/BaseType.js";
import { NumberType } from "../Type/NumberType.js";
import { ObjectProperty, ObjectType } from "../Type/ObjectType.js";
import { ReferenceType } from "../Type/ReferenceType.js";
import { UndefinedType } from "../Type/UndefinedType.js";
import { UnionType } from "../Type/UnionType.js";
import type { TypeFormatter } from "../TypeFormatter.js";
import { getAllOfDefinitionReducer } from "../Utils/allOfDefinition.js";
import { derefAnnotatedType, derefType } from "../Utils/derefType.js";
import { preserveAnnotation } from "../Utils/preserveAnnotation.js";
import { removeUndefined } from "../Utils/removeUndefined.js";
import type { StringMap } from "../Utils/StringMap.js";
import { uniqueArray } from "../Utils/uniqueArray.js";
import { NeverType } from "../Type/NeverType.js";

/**
 * A `number` index signature accepts every key that is the string form of a number, so not only array indexes.
 * Exponents, `NaN` and `Infinity` are left out.
 */
const NUMERIC_KEY = String.raw`^-?[0-9]+(\.[0-9]+)?$`;

export class ObjectTypeFormatter implements SubTypeFormatter {
    public constructor(protected childTypeFormatter: TypeFormatter) {}

    public supportsType(type: BaseType): boolean {
        return type instanceof ObjectType;
    }

    public getDefinition(type: ObjectType): Definition {
        const types = type.getBaseTypes();
        const definition =
            types.length === 0
                ? this.getObjectDefinition(type)
                : types.reduce(getAllOfDefinitionReducer(this.childTypeFormatter), this.getObjectDefinition(type));

        const itemType = this.getArrayLikeItemType(type);
        if (!itemType) {
            return definition;
        }

        // Arrays are ArrayLike values, and JSON writes them as arrays rather than as `{ length, 0, 1 }`.
        return {
            anyOf: [
                {
                    type: "array",
                    items: this.childTypeFormatter.getDefinition(itemType),
                },
                definition,
            ],
        };
    }

    public getChildren(type: ObjectType): BaseType[] {
        const properties = type.getProperties();
        const additionalProperties: BaseType | boolean = type.getAdditionalProperties();

        const childrenOfBase = type.getBaseTypes().flatMap((baseType) => this.childTypeFormatter.getChildren(baseType));

        const childrenOfAdditionalProps =
            additionalProperties instanceof BaseType ? this.childTypeFormatter.getChildren(additionalProperties) : [];

        const childrenOfProps = properties.flatMap((property) => {
            const propertyType = property.getType();
            if (propertyType instanceof NeverType) {
                return [];
            }

            return this.childTypeFormatter.getChildren(propertyType);
        });

        const children = [...childrenOfBase, ...childrenOfAdditionalProps, ...childrenOfProps];

        return uniqueArray(children);
    }

    protected getObjectDefinition(type: ObjectType): Definition {
        let objectProperties = type.getProperties();
        const additionalProperties: BaseType | boolean = type.getAdditionalProperties();

        if (additionalProperties === false) {
            objectProperties = objectProperties.filter(
                (property) => !(derefType(property.getType()) instanceof NeverType),
            );
        }

        const preparedProperties = objectProperties.map((property) => this.prepareObjectProperty(property));

        const required = preparedProperties
            .filter((property) => property.isRequired())
            .map((property) => property.getName());

        const properties = preparedProperties.reduce((result: StringMap<Definition>, property) => {
            result[property.getName()] = this.childTypeFormatter.getDefinition(property.getType());
            return result;
        }, {});

        return {
            type: "object",
            ...(Object.keys(properties).length > 0 ? { properties } : null),
            ...(required.length > 0 ? { required } : null),
            ...(additionalProperties instanceof BaseType && type.hasNumericIndex()
                ? {
                      patternProperties: {
                          [NUMERIC_KEY]: this.childTypeFormatter.getDefinition(additionalProperties),
                      },
                      additionalProperties: false,
                  }
                : additionalProperties === true ||
                    additionalProperties instanceof AnyType ||
                    additionalProperties instanceof SymbolType
                  ? {}
                  : {
                        additionalProperties:
                            additionalProperties instanceof BaseType
                                ? this.childTypeFormatter.getDefinition(additionalProperties)
                                : additionalProperties,
                    }),
        };
    }

    /**
     * A required `length: number` plus a numeric index is the ArrayLike shape. Extra required properties mean a
     * plain array is not assignable, so those stay object-only. Inherited members count, because an interface can
     * extend ArrayLike without redeclaring them.
     */
    private getArrayLikeItemType(type: ObjectType): BaseType | undefined {
        const seen = new Set<BaseType>();
        let length: ObjectProperty | undefined;
        let itemType: BaseType | undefined;
        let extraRequired = false;

        const visit = (current: BaseType): void => {
            const objectType = derefType(current);
            if (!(objectType instanceof ObjectType) || seen.has(objectType)) {
                return;
            }
            seen.add(objectType);

            for (const property of objectType.getProperties()) {
                if (property.getName() === "length") {
                    length ??= property;
                } else if (property.isRequired()) {
                    extraRequired = true;
                }
            }

            const additionalProperties = objectType.getAdditionalProperties();
            if (itemType === undefined && objectType.hasNumericIndex() && additionalProperties instanceof BaseType) {
                itemType = additionalProperties;
            }

            for (const baseType of objectType.getBaseTypes()) {
                visit(baseType);
            }
        };

        visit(type);

        if (extraRequired || itemType === undefined || length === undefined || !length.isRequired()) {
            return undefined;
        }

        return derefType(length.getType()) instanceof NumberType ? itemType : undefined;
    }

    protected prepareObjectProperty(property: ObjectProperty): ObjectProperty {
        const propertyType = property.getType();
        const propType = derefType(propertyType);

        if (propType instanceof UndefinedType) {
            return new ObjectProperty(property.getName(), propertyType, false);
        } else if (!(propType instanceof UnionType)) {
            return property;
        }

        const { newType: newPropType, numRemoved } = removeUndefined(propType);

        if (numRemoved === 0) {
            return property;
        }

        // A reference only exists on a cycle, so the union contains the object that owns this property. Inlining it
        // would put the object inside its own definition. The reference stays, and `undefined` makes it optional.
        if (derefAnnotatedType(propertyType) instanceof ReferenceType) {
            return new ObjectProperty(property.getName(), propertyType, false);
        }

        return new ObjectProperty(property.getName(), preserveAnnotation(propertyType, newPropType), false);
    }
}
