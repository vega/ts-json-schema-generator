import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - export-local-clause", assertValidSchema("export-local-clause", "*"));
