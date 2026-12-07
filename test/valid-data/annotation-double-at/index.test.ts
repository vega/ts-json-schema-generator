import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - annotation-double-at",
    assertValidSchema("annotation-double-at", "MyObject", { extraTags: ["custom"], markdownDescription: true }),
);
