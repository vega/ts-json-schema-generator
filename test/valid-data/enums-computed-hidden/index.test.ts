import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - enums-computed-hidden", assertValidSchema("enums-computed-hidden", "Enum"));
