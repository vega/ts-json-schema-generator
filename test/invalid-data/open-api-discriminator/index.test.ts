import { it } from "node:test";
import { assertInvalidSchema } from "../../utils";

it(
    "invalid-data - open-api-discriminator",
    assertInvalidSchema(
        "open-api-discriminator",
        "MyType",
        'Cannot use the OpenAPI discriminator "type" for (A|B|C|null): ' +
            'C does not declare "type" with a literal type; null is not an object; A and B both have the value "A".',
        { discriminatorType: "open-api" },
    ),
);
