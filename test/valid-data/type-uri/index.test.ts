import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - type-uri",
    // `URL` is declared by the DOM library and `@types/node`, which only the default compiler options load.
    assertValidSchema("type-uri", "MyObject", { tsconfig: undefined }),
);
