import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - discriminator-open-api",
    assertValidSchema(
        "discriminator-open-api",
        "MyObject",
        { discriminatorType: "open-api" },
        {
            validSamples: [
                // tests #2010: members that are intersections
                { intersection: { id_type: "a1", id: "x", name: "x", address: "x" } },
                { nullable: null },
                { nullable: { kind: "a", a: "x" } },
            ],
            invalidSamples: [
                { intersection: { id_type: "a1", id: "x" } },
                { intersection: { id_type: "a3", id: "x", name: "x", address: "x" } },
                { nullable: { kind: "a", b: "x" } },
            ],
        },
    ),
);
