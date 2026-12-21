import type { ValidateFunction } from "ajv";
import Ajv from "ajv";
import assert from "node:assert";
import path from "node:path";
import { test } from "node:test";
import { createFormatter } from "../../../factory/formatter";
import { createParser } from "../../../factory/parser";
import { createProgram } from "../../../factory/program";
import type { CompletedConfig } from "../../../src/Config.js";
import { DEFAULT_CONFIG } from "../../../src/Config.js";
import { SchemaGenerator } from "../../../src/SchemaGenerator.js";
import type { AnnotatedType } from "../../../src/Type/AnnotatedType.js";
import type { BaseType } from "../../../src/Type/BaseType.js";
import { AnnotatedTypeFormatter } from "../../../src/TypeFormatter/AnnotatedTypeFormatter.js";
import { assertValidSchema } from "../../utils";

interface Case {
    /** The property that the tag names. */
    property: string;
    /** The other properties of the members with the values to try. The first value is the one for a valid member. */
    fields: Record<string, unknown[]>;
    /** The reason why the union cannot have the OpenAPI discriminator. Without it, that schema is compared too. */
    openApi?: RegExp;
}

const text = ["x", 1];
const ab = { a: text, b: text };

const cases: Record<string, Case> = {
    // tests #1492 bug, tests #1836 bug
    Animal: {
        property: "animal_type",
        fields: {
            found_in: ["ocean", "lake"],
            can_fly: [true, "x"],
            likes_to_eat: [{ animal_type: "fish", found_in: "river" }, { animal_type: "fish" }],
        },
    },
    // tests #1682 bug
    LiteralUnionKinds: { property: "kind", fields: ab },
    // tests #1718 bug
    NamedKinds: { property: "kind", fields: ab, openApi: /declares "kind" with a named type/ },
    // tests #1750 bug
    Pet: { property: "animal", fields: { color: ["red", "ash", "blue"] }, openApi: /both have the value "cat"/ },
    // tests #2323 bug
    SharedKind: {
        property: "kind",
        fields: { name: text, customElement: [true, false] },
        openApi: /both have the value "class"/,
    },
    // tests #2424 bug
    MissingKind: { property: "kind", fields: { name: text, value: [1, "x"] }, openApi: /does not have "kind"/ },
    // tests #2631 bug
    OptionalKind: {
        property: "attribute",
        fields: { kind: ["field", "x"], name: text },
        openApi: /does not declare "attribute" with a literal type/,
    },
    // tests #2609 bug
    PresenceOnly: { property: "type", fields: { other: text }, openApi: /does not have "type"/ },
    NonLiteralKinds: {
        property: "kind",
        fields: { b: text, s: text, t: text },
        openApi: /does not declare "kind" with a literal type/,
    },
    AnnotatedKind: {
        property: "kind",
        fields: { a: text, p: text },
        openApi: /does not declare "kind" with a literal type/,
    },
    WithNull: { property: "kind", fields: ab, openApi: /null is not an object/ },
    SingleMember: { property: "kind", fields: { a: text }, openApi: /null is not an object/ },
    TaggedNullableAlias: { property: "kind", fields: ab },
    AnnotatedMembers: {
        property: "kind",
        fields: { ...ab, c: text, d: text, free: text },
        openApi: /is not an object/,
    },
    // tests #2046
    WithOpenObject: {
        property: "kind",
        fields: { ...ab, free: text },
        openApi: /does not declare "kind" with a literal type/,
    },
    OtherLiterals: {
        property: "kind",
        fields: { one: text, flag: text, two: text },
        openApi: /has the value 1, which is not a string.*"kind" is optional in/,
    },
    Inherited: {
        property: "kind",
        fields: { name: text, radius: [1, "x"], side: [1, "x"], other: [true, "x"] },
        openApi: /does not declare "kind" with a literal type/,
    },
    TaggedAlias: { property: "kind", fields: ab },
    // tests #2010
    Intersections: { property: "id_type", fields: { id: text, name: text, address: text } },
};

/** Formats a tagged union like the same union without the tag. */
class UntaggedTypeFormatter extends AnnotatedTypeFormatter {
    protected override getAnnotatedType(type: AnnotatedType): BaseType {
        return type.getType();
    }
}

function compile(generator: SchemaGenerator, type: string): ValidateFunction {
    // oxlint-disable-next-line unicorn/prefer-structured-clone -- Not a copy: the JSON form drops `undefined` values.
    return new Ajv({ discriminator: true }).compile(JSON.parse(JSON.stringify(generator.createSchema(type))));
}

/**
 * Objects with up to three of the fields, each without the property and with every kind, and values of other types.
 */
function createInstances(item: Case, kinds: unknown[]): unknown[] {
    const names = Object.keys(item.fields).sort();
    const bodies: object[] = [{}];

    for (const [index, first] of names.entries()) {
        for (const value of item.fields[first]) {
            bodies.push({ [first]: value });
        }
        for (const [offset, second] of names.slice(index + 1).entries()) {
            const pair = { [first]: item.fields[first][0], [second]: item.fields[second][0] };
            bodies.push(pair);
            for (const third of names.slice(index + offset + 2)) {
                bodies.push({ ...pair, [third]: item.fields[third][0] });
            }
        }
    }

    const instances: unknown[] = ["text", 1, null, true, [], ["a"]];
    for (const body of bodies) {
        instances.push(body);
        for (const kind of kinds) {
            instances.push({ ...body, [item.property]: kind });
        }
    }

    return instances;
}

test("valid-data - discriminator", assertValidSchema("discriminator", "*"));

test("valid-data - discriminator - accepts what the union without the tag accepts", async (t) => {
    const config: CompletedConfig = {
        ...DEFAULT_CONFIG,
        path: path.resolve("test/valid-data/discriminator/main.ts"),
        skipTypeCheck: true,
    };
    const program = createProgram(config);
    const parser = createParser(program, config);

    using tagged = new SchemaGenerator(program, parser, createFormatter(config), config, true);
    const openApi = new SchemaGenerator(
        program,
        parser,
        createFormatter({ ...config, discriminatorType: "open-api" }),
        config,
    );
    const untagged = new SchemaGenerator(
        program,
        parser,
        createFormatter(config, (chain, circular) => chain.addTypeFormatter(new UntaggedTypeFormatter(circular))),
        config,
    );

    for (const [type, item] of Object.entries(cases)) {
        await t.test(type, () => {
            const expected = compile(untagged, type);
            const validators = [compile(tagged, type)];

            if (item.openApi) {
                assert.throws(() => openApi.createSchema(type), { message: item.openApi });
            } else {
                validators.push(compile(openApi, type));
            }

            // The literals come from the schema without the tag, so they do not depend on the code under test.
            const kinds = new Set<unknown>(["zzz", "x-1", "p1", 5, null, true, false, { nested: 1 }]);
            JSON.stringify(expected.schema, (key, value: unknown) => {
                if (key === "const") {
                    kinds.add(value);
                } else if (key === "enum" && Array.isArray(value)) {
                    for (const literal of value) {
                        kinds.add(literal);
                    }
                }
                return value;
            });

            const instances = createInstances(item, [...kinds]);
            const accepted = instances.filter((instance) => expected(instance));

            // Without both verdicts, the comparison below says nothing.
            assert.ok(accepted.length > 0 && accepted.length < instances.length);

            for (const validate of validators) {
                for (const instance of instances) {
                    assert.equal(validate(instance), expected(instance), JSON.stringify(instance));
                }
            }
        });
    }
});
