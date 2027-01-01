import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-typeof-module", assertValidSchema("type-typeof-module", "MyType"));
