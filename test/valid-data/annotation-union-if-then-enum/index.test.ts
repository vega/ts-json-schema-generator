import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - annotation-union-if-then-enum",
    assertValidSchema(
        "annotation-union-if-then-enum",
        "AB",
        { jsDoc: "basic" },
        {
            // tests #1682 bug: values of a union of literals were not allowed
            validSamples: [
                { kind: "a", a: "x" },
                { kind: "A", a: "x" },
                { kind: "B", b: "x" },
            ],
            invalidSamples: [
                { kind: "A", b: "x" },
                { kind: "c", a: "x" },
            ],
        },
    ),
);
