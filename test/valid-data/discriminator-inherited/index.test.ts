import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - discriminator-inherited",
    assertValidSchema("discriminator-inherited", "MyType", undefined, {
        validSamples: [
            { kind: "circle", name: "x", radius: 1 },
            { kind: "square", name: "x", side: 1 },
            { kind: "triangle", name: "x", named: true },
            { kind: "circle", name: "x", named: true },
        ],
        invalidSamples: [
            { kind: "circle", name: "x", side: 1 },
            { kind: "triangle", name: "x", radius: 1 },
            { name: "x", named: true },
        ],
    }),
);
