import { assertValidSchema } from "../../utils";
import { test } from "node:test";

const valid = {
    plain: { kind: "a", a: "x" },
    tagged: { kind: "b", b: "x" },
    taggedTwice: { kind: "a", a: "x" },
    described: { kind: "a", a: "x" },
    partial: {},
    intersection: { kind: "b", b: "x", more: "x" },
};

test(
    "valid-data - discriminator-alias",
    assertValidSchema("discriminator-alias", "MyObject", undefined, {
        validSamples: [valid],
        invalidSamples: [
            { ...valid, tagged: { kind: "b", a: "x" } },
            { ...valid, taggedTwice: { kind: "a", b: "x" } },
            { ...valid, described: { kind: "c", a: "x" } },
            { ...valid, intersection: { kind: "b", b: "x" } },
        ],
    }),
);
