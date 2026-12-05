import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - class-parameter-property-comments", assertValidSchema("class-parameter-property-comments", "*"));
