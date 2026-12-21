import { assertValidSchema } from "../../utils";
import { test } from "node:test";

// tests #1750 bug: "Duplicate discriminator values: cat" for an intersection with another tagged union
test(
    "valid-data - discriminator-nested",
    assertValidSchema("discriminator-nested", "Pet", undefined, {
        validSamples: [{ animal: "cat", color: "red" }, { animal: "cat", color: "ash" }, { animal: "dog" }],
        invalidSamples: [{ animal: "cat", color: "blue" }, { animal: "cat" }, { animal: "dog", color: "red" }],
    }),
);
