import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - discriminator-other-literals",
    assertValidSchema("discriminator-other-literals", "MyType", undefined, {
        validSamples: [
            { kind: 1, one: "x" },
            { kind: true, flag: "x" },
            { kind: null, flag: "x" },
            { kind: 2, two: "x" },
            { two: "x" },
        ],
        invalidSamples: [{ kind: "1", one: "x" }, { kind: false, flag: "x" }, { kind: 1, two: "x" }, { one: "x" }],
    }),
);
