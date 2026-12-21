import { assertValidSchema } from "../../utils";
import { test } from "node:test";

// tests #2323 bug: "Duplicate discriminator values: class" for members that another property tells apart
test(
    "valid-data - discriminator-shared-kind",
    assertValidSchema("discriminator-shared-kind", "Declaration", undefined, {
        validSamples: [
            { kind: "function", name: "x" },
            { kind: "class", name: "x" },
            { kind: "class", name: "x", customElement: true },
        ],
        invalidSamples: [
            { kind: "function", name: "x", customElement: true },
            { kind: "class", name: "x", customElement: false },
            { kind: "class" },
        ],
    }),
);
