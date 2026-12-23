import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-mapped-interface-method", assertValidSchema("type-mapped-interface-method", "MyType"));
