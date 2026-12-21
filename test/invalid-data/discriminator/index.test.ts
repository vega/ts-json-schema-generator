import { it } from "node:test";
import { assertInvalidSchema } from "../../utils";

it(
    "invalid-data - discriminator - misspelled",
    assertInvalidSchema(
        "discriminator",
        "Misspelled",
        'Cannot discriminate (A|B) by "typo": the property does not tell its members apart.',
    ),
);

it(
    "invalid-data - discriminator - unnamed",
    assertInvalidSchema("discriminator", "Unnamed", "The discriminator tag must name a property."),
);

it(
    "invalid-data - discriminator - open-api",
    assertInvalidSchema(
        "discriminator",
        "OpenApi",
        'Cannot use the OpenAPI discriminator "type" for (A|SameValue|Text|Missing|Optional|Named|Numeric|Union|null): ' +
            'Text does not declare "type" with a literal type; ' +
            "null is not an object; " +
            'A and SameValue both have the value "A"; ' +
            'Missing does not have "type"; ' +
            '"type" is optional in Optional; ' +
            'Named declares "type" with a named type; ' +
            "Numeric has the value 1, which is not a string; " +
            "Union is a union.",
        { discriminatorType: "open-api" },
    ),
);
