import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - merged-declarations", assertValidSchema("merged-declarations", "*"));
