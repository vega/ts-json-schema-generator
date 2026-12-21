import { assertValidSchema } from "../../utils";
import { test } from "node:test";

// tests #2010: the OpenAPI discriminator of members that are intersections
test(
    "valid-data - discriminator-intersection",
    assertValidSchema(
        "discriminator-intersection",
        "A",
        { discriminatorType: "open-api" },
        {
            validSamples: [{ id_type: "a1", id: "x", name: "x", address: "x" }],
            invalidSamples: [
                { id_type: "a1", id: "x" },
                { id_type: "a3", id: "x", name: "x", address: "x" },
            ],
        },
    ),
);
