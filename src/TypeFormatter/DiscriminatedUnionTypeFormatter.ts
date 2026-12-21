import type { JSONSchema7 } from "json-schema";
import type { Config } from "../Config.js";
import { JsonTypeError } from "../Error/Errors.js";
import type { Definition } from "../Schema/Definition.js";
import type { SubTypeFormatter } from "../SubTypeFormatter.js";
import type { BaseType } from "../Type/BaseType.js";
import { DiscriminatedUnionType } from "../Type/DiscriminatedUnionType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { NullType } from "../Type/NullType.js";
import { UnionType } from "../Type/UnionType.js";
import type { TypeFormatter } from "../TypeFormatter.js";
import { derefType } from "../Utils/derefType.js";
import {
    createDiscriminatorTable,
    getDiscriminatorValues,
    type DiscriminatorMember,
    type DiscriminatorTable,
    type DiscriminatorValue,
} from "../Utils/discriminatorTable.js";
import { uniqueArray } from "../Utils/uniqueArray.js";

interface Clause {
    if: Definition;
    members: DiscriminatorMember[];
}

export class DiscriminatedUnionTypeFormatter implements SubTypeFormatter {
    public constructor(
        protected childTypeFormatter: TypeFormatter,
        protected discriminatorType: Config["discriminatorType"] = "json-schema",
    ) {}

    public supportsType(type: BaseType): boolean {
        return type instanceof DiscriminatedUnionType;
    }

    public getDefinition(type: DiscriminatedUnionType): Definition {
        const table = createDiscriminatorTable(type.getUnion(), type.getDiscriminator());

        return this.discriminatorType === "open-api"
            ? this.getOpenApiDefinition(type, table)
            : this.getJsonSchemaDefinition(type, table);
    }

    public getChildren(type: DiscriminatedUnionType): BaseType[] {
        return uniqueArray(
            type
                .getUnion()
                .getTypes()
                .flatMap((item) => this.childTypeFormatter.getChildren(item)),
        );
    }

    /**
     * Every instance reaches exactly one clause, and that clause lists every member that can accept the instance. So
     * the schema accepts exactly what the `anyOf` of the members accepts, whatever the table says about them.
     */
    protected getJsonSchemaDefinition(type: DiscriminatedUnionType, table: DiscriminatorTable): Definition {
        const discriminator = type.getDiscriminator();
        const values = getDiscriminatorValues(table);
        const wildcards = table.members.filter((member) => member.values === "any");
        const optionals = table.members.filter((member) => member.optional);
        // Without a member that allows it, the top-level `required` already rejects an absent property.
        const present = optionals.length > 0 ? { required: [discriminator] } : null;

        // The values that the same members accept share a clause.
        const groups = new Map<string, { values: DiscriminatorValue[]; members: DiscriminatorMember[] }>();
        for (const value of values) {
            const members = table.members.filter((member) => member.values === "any" || member.values.has(value));
            const key = members.map((member) => table.members.indexOf(member)).join(",");
            const group = groups.get(key) ?? { values: [], members };
            group.values.push(value);
            groups.set(key, group);
        }

        const clauses: Clause[] = [...groups.values()].map((group) => ({
            if: { properties: { [discriminator]: this.getValuesDefinition(group.values) }, ...present },
            members: group.members,
        }));

        if (optionals.length > 0) {
            clauses.push({ if: { not: { required: [discriminator] } }, members: optionals });
        }

        if (wildcards.length > 0) {
            const other = values.length > 0 ? { properties: { [discriminator]: { not: { enum: values } } } } : null;
            clauses.push({ if: { ...other, required: [discriminator] }, members: wildcards });
        }

        // A misspelled property is in no member, so the only clause lists every member. A single member has nothing to
        // be told apart from, and only needs to have the property.
        const [first] = table.members;
        const narrows =
            table.members.length === 1
                ? first.values === "any" || first.values.size > 0
                : clauses.some((clause) => clause.members.length < table.members.length);

        if (!narrows) {
            throw new JsonTypeError(
                `Cannot discriminate ${type.getName()} by "${discriminator}": the property does not tell its members apart.`,
                type,
            );
        }

        const definition: Definition = {
            type: "object",
            ...(wildcards.length === 0 ? { properties: { [discriminator]: { enum: values } } } : null),
            ...(optionals.length === 0 ? { required: [discriminator] } : null),
            allOf: clauses.map((clause) => ({ if: clause.if, then: this.getAnyOfDefinition(clause.members) })),
        };

        return table.others.length === 0
            ? definition
            : { anyOf: [definition, ...table.others.map((other) => this.childTypeFormatter.getDefinition(other))] };
    }

    /**
     * The keyword cannot express a union that breaks one of its rules, so that union is an error.
     */
    protected getOpenApiDefinition(type: DiscriminatedUnionType, table: DiscriminatorTable): Definition {
        const discriminator = type.getDiscriminator();
        const problems = table.others.map((other) => `${other.getName()} is not an object`);
        const owners = new Map<DiscriminatorValue, DiscriminatorMember>();

        for (const member of table.members) {
            const name = member.type.getName();

            if (derefType(member.type) instanceof UnionType) {
                problems.push(`${name} is a union`);
            } else if (member.values === "any") {
                problems.push(`${name} does not declare "${discriminator}" with a literal type`);
            } else if (member.values.size === 0) {
                problems.push(`${name} does not have "${discriminator}"`);
            } else if (member.optional) {
                problems.push(`"${discriminator}" is optional in ${name}`);
            } else if (!member.inline) {
                problems.push(`${name} declares "${discriminator}" with a named type`);
            } else {
                for (const value of member.values) {
                    const owner = owners.get(value);
                    if (typeof value !== "string") {
                        problems.push(`${name} has the value ${JSON.stringify(value)}, which is not a string`);
                    } else if (owner) {
                        problems.push(`${owner.type.getName()} and ${name} both have the value "${value}"`);
                    }
                    owners.set(value, member);
                }
            }
        }

        if (problems.length > 0) {
            throw new JsonTypeError(
                `Cannot use the OpenAPI discriminator "${discriminator}" for ${type.getName()}: ${problems.join("; ")}.`,
                type,
            );
        }

        return {
            type: "object",
            discriminator: { propertyName: discriminator },
            required: [discriminator],
            oneOf: table.members.map((member) => this.childTypeFormatter.getDefinition(member.type)),
        } as JSONSchema7;
    }

    protected getAnyOfDefinition(members: readonly DiscriminatorMember[]): Definition {
        const definitions = members.map((member) => this.childTypeFormatter.getDefinition(member.type));
        return definitions.length === 1 ? definitions[0] : { anyOf: definitions };
    }

    /**
     * Formats the values like a property of that type, so `"a" | "A"` is `{ type: "string", enum: ["a", "A"] }`.
     */
    protected getValuesDefinition(values: readonly DiscriminatorValue[]): Definition {
        const types = values.map((value) => (value === null ? new NullType() : new LiteralType(value)));
        return this.childTypeFormatter.getDefinition(types.length === 1 ? types[0] : new UnionType(types));
    }
}
