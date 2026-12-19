import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-method-access", assertValidSchema("type-method-access", "MyObject"));
