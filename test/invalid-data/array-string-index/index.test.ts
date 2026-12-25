import { it } from "node:test";
import { assertInvalidSchema } from "../../utils";

it(
    "invalid-data - array-string-index",
    assertInvalidSchema("array-string-index", "MyType", `No additional properties in type "string[]"`, {
        skipTypeCheck: true,
    }),
);
