import { it } from "node:test";
import { assertConfigSchema } from "../../utils";

it(
    "config - jsdoc-inherit-doc",
    assertConfigSchema("jsdoc-inherit-doc", {
        type: "MyObject",
        expose: "export",
        topRef: true,
        jsDoc: "extended",
        markdownDescription: true,
    }),
);
