import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - class-inferred-symbol-keys", assertValidSchema("class-inferred-symbol-keys", "MyObject"));
