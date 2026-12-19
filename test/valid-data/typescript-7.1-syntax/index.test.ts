import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - typescript-7.1-syntax",
    assertValidSchema("typescript-7.1-syntax", "MyObject", {
        // Import attributes and source imports need an ES module target, which the default options do not have.
        tsconfig: "test/valid-data/typescript-7.1-syntax/tsconfig.json",
    }),
);
