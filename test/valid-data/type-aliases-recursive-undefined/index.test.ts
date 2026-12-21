import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - type-aliases-recursive-undefined",
    assertValidSchema("type-aliases-recursive-undefined", "MyObject", undefined, {
        validSamples: [{ list: { head: { value: "a" }, tail: { head: { value: "b" } } }, chain: { value: "a" } }],
        invalidSamples: [{ list: { head: { value: "a" }, tail: { head: 1 } } }],
    }),
);
