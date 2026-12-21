import { assertValidSchema } from "../../utils";
import { test } from "node:test";

// tests #1836 bug: 'Type "Animal" has multiple definitions' for a member that refers to the union
test(
    "discriminator-recursive",
    assertValidSchema("discriminator-recursive", "*", { jsDoc: "basic", discriminatorType: "open-api" }),
);
