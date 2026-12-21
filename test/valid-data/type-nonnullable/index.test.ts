import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-nonnullable", assertValidSchema("type-nonnullable", "MyType"));
