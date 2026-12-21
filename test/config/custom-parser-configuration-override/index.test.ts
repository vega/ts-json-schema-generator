import { it } from "node:test";
import { SyntaxKind, type Node } from "typescript/ast";
import type { BaseType, Context, ReferenceType, SubNodeParser } from "../../../index";
import { StringType } from "../../../src/Type/StringType";
import { assertConfigSchema } from "../../utils";

class ExampleNullParser implements SubNodeParser {
    supportsNode(node: Node): boolean {
        return node.kind === SyntaxKind.NullKeyword;
    }
    createType(node: Node, context: Context, reference?: ReferenceType): BaseType {
        return new StringType();
    }
}

it(
    "config - custom-parser-configuration-override",
    assertConfigSchema(
        "custom-parser-configuration-override",
        {
            type: "MyObject",
        },
        false,
        undefined,
        (parser) => parser.addNodeParser(new ExampleNullParser()),
    ),
);
