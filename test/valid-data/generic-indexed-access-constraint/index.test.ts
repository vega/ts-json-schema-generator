import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "generic-indexed-access-constraint",
    assertValidSchema("generic-indexed-access-constraint", "MyObject", undefined, {
        validSamples: [
            { b: 1, a: 42, indexed: "text", neutral: null },
            { b: 1, aliased: { color: "red" }, documented: {}, neutral: "anything" },
            { b: 1, select: { disabled: false }, intersection: { select: { color: "red" } } },
            { b: 1, union: { select: {} }, mixed: { select: {} }, narrow: { select: {} } },
        ],
        invalidSamples: [
            { b: 1, indexed: 42 },
            { b: 1, aliased: { extra: true } },
            { b: 1, documented: { extra: true } },
            { b: 1, intersection: { select: { extra: true } } },
            { b: 1, union: { select: { color: 1 } } },
            { b: 1, narrow: { select: { color: 1 } } },
        ],
    }),
);
