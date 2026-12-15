import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-index-signature-number", assertValidSchema("type-index-signature-number", "MyObject"));
