import { it } from "node:test";
import { assertConfigSchema } from "../../utils";

it(
    "config - additional-properties-single-key",
    assertConfigSchema("additional-properties-single-key", {
        type: "MyObject",
        additionalProperties: true,
    }),
);
