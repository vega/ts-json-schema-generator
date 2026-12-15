import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - class-inferred-generic-operators-fallback",
    assertValidSchema("class-inferred-generic-operators-fallback", "MyObject"),
);
