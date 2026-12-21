import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - discriminator-kinds",
    assertValidSchema("discriminator-kinds", "MyObject", undefined, {
        validSamples: [
            // tests #1718 bug: the values of a named type were missing in the allowed values
            { named: { kind: "A", a: "x" } },
            { named: { kind: "B", b: "x" } },

            { literals: { kind: 1, one: "x" } },
            { literals: { kind: false, bool: "x" } },
            { literals: { kind: null, null: "x" } },
            { literals: { kind: 2, two: "x" } },
            { literals: { two: "x" } },
            { literals: { undefined: "x" } },

            { inherited: { kind: "circle", name: "x", radius: 1 } },
            { inherited: { kind: "triangle", name: "x", named: true } },
            { inherited: { kind: "circle", name: "x", named: true } },

            { nonLiteral: { kind: "a", a: "x" } },
            { nonLiteral: { kind: "anything", other: "x" } },
            // `Other` also accepts the value of `A`
            { nonLiteral: { kind: "a", other: "x" } },
            { nonLiteral: { kind: "p1", pattern: "x" } },
            { nonLiteral: { pattern: "x" } },

            // An annotation that replaces a keyword of the property decides the values
            { replaced: { kind: "replaced", replaced: "x" } },
            { replaced: { kind: 1, asNumber: "x" } },
            { replaced: { kind: "b", b: "x" } },

            { optional: { kind: "field", name: "x" } },
            { optional: { kind: "field", name: "x", attribute: "y" } },
        ],
        invalidSamples: [
            { named: { kind: "A", b: "x" } },
            { named: { kind: "c", a: "x" } },

            { literals: { kind: "1", one: "x" } },
            { literals: { kind: 1, two: "x" } },
            { literals: { kind: 0, bool: "x" } },
            { literals: { one: "x" } },

            { inherited: { kind: "circle", name: "x", side: 1 } },
            { inherited: { kind: "triangle", name: "x", radius: 1 } },
            { inherited: { name: "x", named: true } },

            { nonLiteral: { kind: "b", a: "x" } },
            { nonLiteral: { kind: 1, other: "x" } },
            { nonLiteral: { other: "x" } },

            { replaced: { kind: "r", replaced: "x" } },
            { replaced: { kind: "a", asNumber: "x" } },
            { replaced: { kind: "b", a: "x" } },

            // tests #2631 bug: an optional discriminator that is not a literal accepted a value of any type
            { optional: { kind: "field", name: "x", attribute: 42 } },
        ],
    }),
);
