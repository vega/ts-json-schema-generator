import { it } from "node:test";
import { assertInvalidSchema } from "../../utils";

it(
    "invalid-data - misspelled-discriminator",
    assertInvalidSchema(
        "misspelled-discriminator",
        "MyType",
        'Cannot discriminate (A|B) by "typo": the property does not tell its members apart.',
    ),
);
