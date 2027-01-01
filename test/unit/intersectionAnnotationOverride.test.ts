import assert from "node:assert";
import { describe, it } from "node:test";
import { IntersectionTypeFormatter } from "../../src/TypeFormatter/IntersectionTypeFormatter.js";
import { IntersectionType } from "../../src/Type/IntersectionType.js";
import { StringType } from "../../src/Type/StringType.js";
import type { TypeFormatter } from "../../src/TypeFormatter.js";

describe("intersection annotation override", () => {
    it("keeps a boolean property schema and still overrides an object property", () => {
        const earlier = new StringType();
        const later = new StringType(true);
        const child: TypeFormatter = {
            getDefinition(type) {
                if (type === later) {
                    return {
                        type: "object",
                        properties: {
                            flag: true,
                            name: { type: "string", title: "later", format: "email" },
                        },
                    };
                }
                return {
                    type: "object",
                    properties: {
                        flag: false,
                        name: { type: "string", title: "earlier" },
                    },
                };
            },
            getChildren() {
                return [];
            },
        };

        const definition = new IntersectionTypeFormatter(child).getDefinition(new IntersectionType([earlier, later]));
        assert.deepStrictEqual(definition.properties, {
            flag: false,
            name: { type: "string", title: "later", format: "email" },
        });
    });
});
