import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-indexed-circular-interface", assertValidSchema("type-indexed-circular-interface", "MyObject"));
