import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - discriminator-members",
    assertValidSchema("discriminator-members", "MyObject", undefined, {
        validSamples: [
            // tests #1750 bug: "Duplicate discriminator values: cat" for an intersection with another tagged union
            { nested: { animal: "cat", color: "red" } },
            { nested: { animal: "cat", color: "ash" } },
            { nested: { animal: "dog" } },

            // tests #2323 bug: "Duplicate discriminator values: class" for members that another property tells apart
            { shared: { kind: "function", name: "x" } },
            { shared: { kind: "class", name: "x" } },
            { shared: { kind: "class", name: "x", customElement: true } },

            { withNull: null, single: null, nullableMember: null, nullableAlias: null, otherUnions: null },
            { withNull: { kind: "b", b: "x" } },
            { single: { kind: "a", a: "x" } },
            { nullableMember: { kind: "c", c: "x" } },
            { nullableAlias: { kind: "a", a: "x" } },

            { unions: { kind: "b", b: "x" } },
            { unions: { kind: "c", c: "x" } },
            { otherUnions: { kind: "b", b: "x" } },
            { otherUnions: { kind: "anything", text: "x" } },

            { open: { kind: "a", a: "x" } },
            { open: { other: 1 } },

            { recursive: { child: {} } },
            { recursive: { kind: "node", child: { kind: "leaf" } } },
        ],
        invalidSamples: [
            { nested: { animal: "cat", color: "blue" } },
            { nested: { animal: "cat" } },
            { nested: { animal: "dog", color: "red" } },

            { shared: { kind: "function", name: "x", customElement: true } },
            { shared: { kind: "class", name: "x", customElement: false } },

            { withNull: { kind: "b", a: "x" } },
            { single: { kind: "b", b: "x" } },
            { nullableMember: { kind: "c", a: "x" } },
            { nullableAlias: { kind: "a", b: "x" } },

            { unions: null },
            { unions: { kind: "b", c: "x" } },
            { unions: { kind: "hidden" } },
            { otherUnions: { kind: "a", b: "x" } },

            { open: { kind: "a" } },

            { recursive: { child: { kind: "zzz" } } },
        ],
    }),
);
