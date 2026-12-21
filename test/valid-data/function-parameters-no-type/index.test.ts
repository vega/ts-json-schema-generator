import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test("valid-data - function-parameters-no-type", assertValidSchema("function-parameters-no-type", "myFunction"));
