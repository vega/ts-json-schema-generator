import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - annotation-union-if-then",
    assertValidSchema(
        "annotation-union-if-then",
        "Animal",
        { jsDoc: "basic" },
        {
            validSamples: [
                { animal_type: "fish", found_in: "ocean" },
                { animal_type: "bird", can_fly: true },
            ],
            invalidSamples: [
                // tests #1492 bug: a value that no member has was accepted
                { animal_type: "cat", can_fly: true },
                { animal_type: "fish", can_fly: true },
                { found_in: "ocean" },
            ],
        },
    ),
);
