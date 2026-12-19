import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - enums-computed-runtime", assertValidSchema("enums-computed-runtime", "Enum"));
