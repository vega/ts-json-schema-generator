import { test } from "node:test";
import { assertValidSchema } from "../../utils";

test(
    "valid-data - type-intersection-literal-union",
    assertValidSchema("type-intersection-literal-union", "MyObject", undefined, {
        validSamples: [
            {
                common: "b",
                narrowed: "a",
                narrowedNumber: 1,
                prefixed: { user_name: "Alice", user_age: 30 },
                capitalized: { getName: "Alice", getAge: 30 },
            },
        ],
        invalidSamples: [
            {
                common: "a",
                narrowed: "a",
                narrowedNumber: 1,
                prefixed: { user_name: "Alice", user_age: 30 },
                capitalized: { getName: "Alice", getAge: 30 },
            },
            {
                common: "b",
                narrowed: "zzz",
                narrowedNumber: 1,
                prefixed: { user_name: "Alice", user_age: 30 },
                capitalized: { getName: "Alice", getAge: 30 },
            },
            {
                common: "b",
                narrowed: "a",
                narrowedNumber: 1,
                prefixed: {},
                capitalized: { getName: "Alice", getAge: 30 },
            },
        ],
    }),
);
