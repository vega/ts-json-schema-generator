import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - jsdoc-merged-declarations", assertValidSchema("jsdoc-merged-declarations", "MyObject"));
