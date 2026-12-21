import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - discriminator-non-literal-kind",
    assertValidSchema("discriminator-non-literal-kind", "MyType", undefined, {
        validSamples: [
            { kind: "a", a: "x" },
            { kind: "anything", other: "x" },
            // `Other` also accepts the value of `A`
            { kind: "a", other: "x" },
            { kind: "p1", pattern: "x" },
            { pattern: "x" },
        ],
        invalidSamples: [{ kind: "b", a: "x" }, { kind: 1, other: "x" }, { other: "x" }],
    }),
);
