import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-no-infer", assertValidSchema("type-no-infer", "MyObject"));
