import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - annotation-additional-properties",
    assertValidSchema("annotation-additional-properties", "MyObject", { jsDoc: "basic" }),
);
