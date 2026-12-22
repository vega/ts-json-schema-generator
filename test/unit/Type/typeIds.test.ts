import assert from "node:assert";
import { describe, it } from "node:test";
import { ConstructorType } from "../../../src/Type/ConstructorType.js";
import { FunctionType } from "../../../src/Type/FunctionType.js";
import { StringType } from "../../../src/Type/StringType.js";
import { UnknownType } from "../../../src/Type/UnknownType.js";

describe("type ids used as generic argument cache keys", () => {
    it("keeps plain ids when there is nothing to tell apart", () => {
        assert.strictEqual(new FunctionType().getId(), "function");
        assert.strictEqual(new ConstructorType().getId(), "constructor");
        assert.strictEqual(new StringType().getId(), "string");
        assert.strictEqual(new UnknownType().getId(), "unknown");
    });

    it("distinguishes functions by their signature", () => {
        const a = new FunctionType(undefined, undefined, undefined, "(host: string) => boolean");
        const b = new FunctionType(undefined, undefined, undefined, "() => number");
        assert.notStrictEqual(a.getId(), b.getId());
    });

    it("distinguishes constructors by their signature", () => {
        const a = new ConstructorType(undefined, undefined, "new (host: string) => A");
        const b = new ConstructorType(undefined, undefined, "new () => B");
        assert.notStrictEqual(a.getId(), b.getId());
    });

    it("distinguishes strings that preserve literals", () => {
        assert.notStrictEqual(new StringType(true).getId(), new StringType().getId());
    });

    it("distinguishes unknown types that come from an error", () => {
        assert.notStrictEqual(new UnknownType(true).getId(), new UnknownType(false).getId());
    });
});
