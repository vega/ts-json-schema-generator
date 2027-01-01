import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-keyof-circular", assertValidSchema("type-keyof-circular", "*"));
