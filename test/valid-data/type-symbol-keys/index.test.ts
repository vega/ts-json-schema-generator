import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-symbol-keys", assertValidSchema("type-symbol-keys", "MyObject"));
