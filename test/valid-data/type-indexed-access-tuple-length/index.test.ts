import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - type-indexed-access-tuple-length",
    assertValidSchema("type-indexed-access-tuple-length", "MyObject"),
);
