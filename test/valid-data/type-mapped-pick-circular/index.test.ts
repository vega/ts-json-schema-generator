import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-mapped-pick-circular", assertValidSchema("type-mapped-pick-circular", "MyType"));
