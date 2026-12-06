import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-keyof-object-inherited-index", assertValidSchema("type-keyof-object-inherited-index", "*"));
