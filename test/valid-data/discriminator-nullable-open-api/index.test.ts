import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - discriminator-nullable-open-api",
    assertValidSchema(
        "discriminator-nullable-open-api",
        "MyType",
        { discriminatorType: "open-api" },
        {
            validSamples: [null, { kind: "a", a: "x" }],
            invalidSamples: [{ kind: "a", b: "x" }],
        },
    ),
);
