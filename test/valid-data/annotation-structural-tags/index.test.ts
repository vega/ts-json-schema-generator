import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - annotation-structural-tags",
    assertValidSchema("annotation-structural-tags", "MyObject", {
        jsDoc: "basic",
        extraTags: ["see", "throws", "satisfies", "param", "returns", "template", "augments", "implements"],
    }),
);
