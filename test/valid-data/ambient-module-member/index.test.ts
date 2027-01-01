import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - ambient-module-member", assertValidSchema("ambient-module-member", "MyObject"));
