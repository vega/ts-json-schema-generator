import { it } from "node:test";
import { assertConfigSchema } from "../../utils";

it(
    "config - mapped-intersection-array",
    assertConfigSchema("mapped-intersection-array", {
        type: "MyObject",
        additionalProperties: true,
    }),
);
