import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - generic-root", assertValidSchema("generic-root", "*", { expose: "all" }));
