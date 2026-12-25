import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - type-interface-method-assignability",
    assertValidSchema("type-interface-method-assignability", "MyType"),
);
