import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - class-inferred-generic-operators",
    assertValidSchema("class-inferred-generic-operators", "MyObject"),
);
