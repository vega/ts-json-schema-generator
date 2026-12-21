import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - discriminator-alias",
    assertValidSchema("discriminator-alias", "MyObject", undefined, {
        validSamples: [
            {
                plain: { kind: "a", a: "x" },
                tagged: { kind: "b", b: "x" },
                taggedTwice: { kind: "a", a: "x" },
                partial: {},
                intersection: { kind: "b", b: "x", more: "x" },
            },
        ],
        invalidSamples: [
            {
                plain: { kind: "a", a: "x" },
                tagged: { kind: "b", b: "x" },
                taggedTwice: { kind: "a", b: "x" },
                partial: {},
                intersection: { kind: "b", b: "x", more: "x" },
            },
            {
                plain: { kind: "a", a: "x" },
                tagged: { kind: "b", b: "x" },
                taggedTwice: { kind: "a", a: "x" },
                partial: {},
                intersection: { kind: "b", b: "x" },
            },
        ],
    }),
);
