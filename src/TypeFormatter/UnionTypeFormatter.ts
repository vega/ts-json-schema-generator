import type { JSONSchema7, JSONSchema7Definition } from "json-schema";
import type { Definition } from "../Schema/Definition.js";
import type { SubTypeFormatter } from "../SubTypeFormatter.js";
import type { BaseType } from "../Type/BaseType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { NeverType } from "../Type/NeverType.js";
import { UnionType } from "../Type/UnionType.js";
import type { TypeFormatter } from "../TypeFormatter.js";
import { derefType } from "../Utils/derefType.js";
import { getTypeByKey } from "../Utils/typeKeys.js";
import { uniqueArray } from "../Utils/uniqueArray.js";
import { JsonTypeError } from "../Error/Errors.js";

type DiscriminatorType = "json-schema" | "open-api";

export class UnionTypeFormatter implements SubTypeFormatter {
    public constructor(
        protected childTypeFormatter: TypeFormatter,
        private discriminatorType?: DiscriminatorType,
    ) {}

    public supportsType(type: BaseType): boolean {
        return type instanceof UnionType;
    }
    private getTypeDefinitions(type: UnionType) {
        return type
            .getTypes()
            .filter((item) => !(derefType(item) instanceof NeverType))
            .map((item) => this.childTypeFormatter.getDefinition(item));
    }

    private getJsonSchemaDiscriminatorDefinition(type: UnionType): Definition {
        const definitions = this.getTypeDefinitions(type);
        const discriminator = type.getDiscriminator();

        if (!discriminator) {
            throw new JsonTypeError("discriminator is undefined", type);
        }

        const unionTypes = type.getTypes().filter((item) => !(derefType(item) instanceof NeverType));
        const kindTypes = unionTypes.map((item) => getTypeByKey(item, new LiteralType(discriminator)));

        // Separate types with and without discriminator field (non-congruent support)
        const typesWithDiscriminator: { kindType: BaseType; definition: Definition }[] = [];
        const typesWithoutDiscriminator: { definition: Definition }[] = [];

        for (let i = 0; i < kindTypes.length; i++) {
            const kindType = kindTypes[i];
            if (kindType === undefined) {
                // Type doesn't have discriminator field
                typesWithoutDiscriminator.push({ definition: definitions[i] });
            } else {
                typesWithDiscriminator.push({ kindType, definition: definitions[i] });
            }
        }

        const kindDefinitions = typesWithDiscriminator.map((item) =>
            this.childTypeFormatter.getDefinition(item.kindType),
        );

        const allOf = [];

        // When some members lack the discriminator field, the positive `if`
        // clauses must require the discriminator so that an object without it
        // falls through to the `not` branch below. For congruent unions the
        // top-level `required` already guarantees its presence, so the extra
        // `required` inside each `if` would needlessly change existing output.
        const hasNonCongruentMembers = typesWithoutDiscriminator.length > 0;

        // Add conditional schemas for types WITH discriminator field
        for (let i = 0; i < typesWithDiscriminator.length; i++) {
            allOf.push({
                if: {
                    properties: { [discriminator]: kindDefinitions[i] },
                    ...(hasNonCongruentMembers ? { required: [discriminator] } : null),
                },
                then: typesWithDiscriminator[i].definition,
            });
        }

        // Add conditional schemas for types WITHOUT discriminator field (non-congruent)
        if (hasNonCongruentMembers) {
            allOf.push({
                if: {
                    not: {
                        properties: { [discriminator]: {} },
                        required: [discriminator],
                    },
                },
                then:
                    typesWithoutDiscriminator.length === 1
                        ? typesWithoutDiscriminator[0].definition
                        : {
                              anyOf: typesWithoutDiscriminator.map((item) => item.definition),
                          },
            });
        }

        const kindValues = kindDefinitions
            .flatMap((item) => item.const ?? item.enum)
            .filter((item): item is string | number | boolean | null => item !== undefined);

        const duplicates = kindValues.filter((item, index) => kindValues.indexOf(item) !== index);
        if (duplicates.length > 0) {
            throw new JsonTypeError(
                `Duplicate discriminator values: ${duplicates.join(", ")} in type ${JSON.stringify(type.getName())}.`,
                type,
            );
        }

        // Build properties only if we have types with discriminator
        const properties =
            kindValues.length > 0
                ? {
                      [discriminator]: {
                          enum: kindValues,
                      },
                  }
                : {};

        // Only require discriminator if all types have it
        const required = typesWithoutDiscriminator.length === 0 ? [discriminator] : [];

        return { type: "object", properties, required, allOf };
    }
    private getOpenApiDiscriminatorDefinition(type: UnionType): Definition {
        const oneOf = this.getTypeDefinitions(type);
        const discriminator = type.getDiscriminator();

        if (!discriminator) {
            throw new JsonTypeError("discriminator is undefined", type);
        }

        return {
            type: "object",
            discriminator: { propertyName: discriminator },
            required: [discriminator],
            oneOf,
        } as JSONSchema7;
    }
    public getDefinition(type: UnionType): Definition {
        const discriminator = type.getDiscriminator();
        if (discriminator !== undefined) {
            if (this.discriminatorType === "open-api") {
                return this.getOpenApiDiscriminatorDefinition(type);
            }
            return this.getJsonSchemaDiscriminatorDefinition(type);
        }

        const definitions = this.getTypeDefinitions(type);

        const flattenedDefinitions: JSONSchema7Definition[] = [];

        // Flatten anyOf inside anyOf unless the anyOf has an annotation
        for (const def of definitions) {
            if (def.anyOf && Object.keys(def).length === 1) {
                flattenedDefinitions.push(...def.anyOf);
            } else {
                flattenedDefinitions.push(def);
            }
        }

        const [first] = flattenedDefinitions;

        // A boolean schema of a custom formatter is not a definition, so it stays inside `anyOf`.
        return flattenedDefinitions.length > 1 || typeof first === "boolean" ? { anyOf: flattenedDefinitions } : first;
    }
    public getChildren(type: UnionType): BaseType[] {
        return uniqueArray(type.getTypes().flatMap((item) => this.childTypeFormatter.getChildren(item)));
    }
}
