import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - class-inferred-infinite-expansion",
    assertValidSchema("class-inferred-infinite-expansion", "MyObject"),
);
