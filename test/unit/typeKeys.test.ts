import assert from "node:assert";
import { describe, it } from "node:test";
import { FunctionType } from "../../src/Type/FunctionType.js";
import { IntersectionType } from "../../src/Type/IntersectionType.js";
import { ObjectProperty, ObjectType } from "../../src/Type/ObjectType.js";
import { StringType } from "../../src/Type/StringType.js";
import { TupleType } from "../../src/Type/TupleType.js";
import { UnionType } from "../../src/Type/UnionType.js";
import { hasTypeKey } from "../../src/Utils/typeKeys.js";

function objectWith(name: string, method?: string): ObjectType {
    return new ObjectType(
        name,
        [],
        [new ObjectProperty("value", new StringType(), true)],
        false,
        false,
        false,
        method ? [new ObjectProperty(method, new FunctionType(), true)] : [],
    );
}

describe("hasTypeKey", () => {
    it("finds a method name that is not a schema property", () => {
        const type = objectWith("service", "start");

        assert.strictEqual(hasTypeKey(type, "value"), true);
        assert.strictEqual(hasTypeKey(type, "start"), true);
        assert.strictEqual(hasTypeKey(type, "missing"), false);
    });

    it("keeps a key that every union member has, including a method", () => {
        const both = new UnionType([objectWith("left", "start"), objectWith("right", "start")]);
        const one = new UnionType([objectWith("left", "start"), objectWith("right")]);

        assert.strictEqual(hasTypeKey(both, "start"), true);
        assert.strictEqual(hasTypeKey(one, "start"), false);
        assert.strictEqual(hasTypeKey(new UnionType([]), "start"), false);
    });

    it("finds a method on either side of an intersection and a tuple index", () => {
        const intersection = new IntersectionType([objectWith("left"), objectWith("right", "start")]);

        assert.strictEqual(hasTypeKey(intersection, "start"), true);
        assert.strictEqual(hasTypeKey(new TupleType([new StringType()]), 0), true);
        assert.strictEqual(hasTypeKey(new TupleType([new StringType()]), "0"), false);
        assert.strictEqual(hasTypeKey(new StringType(), "start"), false);
    });
});
