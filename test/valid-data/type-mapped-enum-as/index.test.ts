import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-mapped-enum-as", assertValidSchema("type-mapped-enum-as", "MyObject"));
