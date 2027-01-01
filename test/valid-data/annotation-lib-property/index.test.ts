import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - annotation-lib-property", assertValidSchema("annotation-lib-property", "MyObject"));
