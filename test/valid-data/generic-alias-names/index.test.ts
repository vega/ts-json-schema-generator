import { test } from "node:test";
import { assertValidSchema } from "../../utils";

test("valid-data - generic-alias-names", assertValidSchema("generic-alias-names", "Root"));
