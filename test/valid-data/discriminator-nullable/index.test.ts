import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - discriminator-nullable",
    assertValidSchema("discriminator-nullable", "MyObject", undefined, {
        validSamples: [
            { withNull: null, singleMember: null, nullableMember: null, nullableAlias: null },
            {
                withNull: { kind: "b", b: "x" },
                singleMember: { kind: "a", a: "x" },
                nullableMember: { kind: "c", c: "x" },
                nullableAlias: { kind: "a", a: "x" },
            },
        ],
        invalidSamples: [
            { withNull: { kind: "b", a: "x" } },
            { singleMember: { kind: "b", b: "x" } },
            { nullableMember: { kind: "c", a: "x" } },
            { nullableAlias: { kind: "a", b: "x" } },
        ],
    }),
);
