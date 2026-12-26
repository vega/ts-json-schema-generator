import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - export-star-namespace",
    assertValidSchema("export-star-namespace", "*", undefined, { mainTsOnly: true }),
);
