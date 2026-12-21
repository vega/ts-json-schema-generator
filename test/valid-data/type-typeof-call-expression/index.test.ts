import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-typeof-call-expression", assertValidSchema("type-typeof-call-expression", "MyType"));
