import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - recursive-conditional-array-element",
    assertValidSchema("recursive-conditional-array-element", "Model", {
        skipTypeCheck: true,
        additionalProperties: true,
    }),
);
