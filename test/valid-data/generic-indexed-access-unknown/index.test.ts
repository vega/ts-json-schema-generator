import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "generic-indexed-access-unknown",
    assertValidSchema("generic-indexed-access-unknown", "Series", undefined, {
        validSamples: [{ aliased: { color: "red" }, intersection: { select: { disabled: false } } }],
        invalidSamples: [{ aliased: { extra: true } }, { intersection: { select: { extra: true } } }],
    }),
);
