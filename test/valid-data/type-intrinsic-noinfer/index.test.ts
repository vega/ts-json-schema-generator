import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - type-intrinsic-noinfer", assertValidSchema("type-intrinsic-noinfer", "MyObject"));
