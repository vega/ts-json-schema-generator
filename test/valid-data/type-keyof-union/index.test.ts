import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-keyof-union", assertValidSchema("type-keyof-union", "MyType"));
