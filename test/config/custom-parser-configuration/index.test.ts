import { it } from "node:test";
import { SyntaxKind, type Node } from "typescript/ast";
import type { BaseType, Context, ReferenceType, SubNodeParser } from "../../../index";
import { StringType } from "../../../src/Type/StringType";
import { assertConfigSchema } from "../../utils";

class ExampleConstructorParser implements SubNodeParser {
    supportsNode(node: Node): boolean {
        return node.kind === SyntaxKind.ConstructorType;
    }
    createType(node: Node, context: Context, reference?: ReferenceType): BaseType {
        return new StringType();
    }
}

it(
    "config - custom-parser-configuration",
    assertConfigSchema(
        "custom-parser-configuration",
        {
            type: "MyObject",
        },
        false,
        undefined,
        (parser) => parser.addNodeParser(new ExampleConstructorParser()),
    ),
);
