import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-literal-method-signature", assertValidSchema("type-literal-method-signature", "MyObject"));
