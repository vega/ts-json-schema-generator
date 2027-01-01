import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-intersection-nested-properties", assertValidSchema("type-intersection-nested-properties", "*"));
