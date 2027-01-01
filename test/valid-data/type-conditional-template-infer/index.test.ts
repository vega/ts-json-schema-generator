import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-conditional-template-infer", assertValidSchema("type-conditional-template-infer", "MyType"));
