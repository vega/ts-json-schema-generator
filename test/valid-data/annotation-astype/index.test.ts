import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - annotation-astype",
    assertValidSchema("annotation-astype", "MyObject", undefined, {
        validSamples: [{ page_size: 10, limit: 5 }, { page_size: "twenty", limit: "five" }, {}],
        invalidSamples: [{ page_size: true }, { limit: 5.5 }],
    }),
);
