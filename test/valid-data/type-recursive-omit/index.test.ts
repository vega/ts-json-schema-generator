import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-recursive-omit", assertValidSchema("type-recursive-omit", "*"));
