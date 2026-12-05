import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - class-inferred-enum-union", assertValidSchema("class-inferred-enum-union", "*"));
