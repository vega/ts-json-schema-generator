import { it } from "node:test";
import { assertInvalidSchema } from "../../utils";

// tests #1494 bug: the schema of members that all have the same value accepted nothing
it(
    "invalid-data - duplicate-discriminator",
    assertInvalidSchema(
        "duplicate-discriminator",
        "MyType",
        'Cannot discriminate (A|B) by "type": the property does not tell its members apart.',
    ),
);
