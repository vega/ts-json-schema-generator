import { it } from "node:test";
import { assertConfigSchema } from "../../utils";

it(
    "config - expose-named-types",
    assertConfigSchema("expose-named-types", {
        type: "MyObject",
        expose: ["MyObject", "PrivateExposedType", "InternalExposedType"],
        topRef: true,
        jsDoc: "extended",
    }),
);
