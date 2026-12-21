import path from "node:path";
import { isFunctionDeclaration, SyntaxKind, TokenFlags, type TypeNode } from "typescript/ast";
import {
    createArrayTypeNode,
    createIdentifier,
    createKeywordTypeNode,
    createLiteralTypeNode,
    createPropertySignatureDeclaration,
    createStringLiteral,
    createToken,
    createTypeLiteralNode,
    createUnionTypeNode,
} from "typescript/ast/factory";
import { createGenerator, createParser, createProgram, createTypeParser } from "../../factory";
import { Context } from "../../src/NodeParser.js";
import { LiteralType } from "../../src/Type/LiteralType.js";
import { NumberType } from "../../src/Type/NumberType.js";
import { ObjectType } from "../../src/Type/ObjectType.js";
import { DEFAULT_CONFIG } from "../../src/Config.js";
import { describe, it } from "node:test";
import assert from "node:assert";

const SOURCE = path.resolve(__dirname, "./source.ts");

function property(name: string, type: TypeNode, optional = false) {
    return createPropertySignatureDeclaration(
        undefined,
        createIdentifier(name),
        optional ? createToken(SyntaxKind.QuestionToken) : undefined,
        type,
    );
}

describe("sourceless-nodes", () => {
    it("tests creating json schemas with types that are not written down in a source file", () => {
        using program = createProgram({ ...DEFAULT_CONFIG, path: SOURCE, skipTypeCheck: true });
        const parser = createParser(program, DEFAULT_CONFIG);
        const typeParser = createTypeParser(program, DEFAULT_CONFIG, parser);
        const typeChecker = program.getProject().checker;

        // Finds the Typescript function declaration node
        const source = program.getSourceFile(SOURCE);
        const fn = source!.statements[0];
        assert.ok(isFunctionDeclaration(fn));

        // Infers the function return type. There is no node for this type.
        const signature = typeChecker.getSignatureFromDeclaration(fn);
        const inferredReturnType = typeChecker.getReturnTypeOfSignature(signature);

        // Generates the json schema of this inferred return type
        const objectType = typeParser.createType(inferredReturnType, fn, new Context(fn));

        assert.ok(objectType !== undefined);
        assert.ok(objectType instanceof ObjectType);

        const [propA, propB] = objectType.getProperties();

        assert.strictEqual(propA.getName(), "a");
        assert.ok(propA.getType() instanceof NumberType);

        assert.strictEqual(propB.getName(), "b");
        assert.ok(propB.getType() instanceof LiteralType);
    });

    it("creates json schemas from nodes created with the factory", () => {
        using generator = createGenerator({ ...DEFAULT_CONFIG, path: SOURCE, skipTypeCheck: true, topRef: false });
        // type literal { a: string; b?: { c: "x" | number[] } }, without a source file
        const node = createTypeLiteralNode([
            property("a", createKeywordTypeNode(SyntaxKind.StringKeyword)),
            property(
                "b",
                createTypeLiteralNode([
                    property(
                        "c",
                        createUnionTypeNode([
                            createLiteralTypeNode(createStringLiteral("x", TokenFlags.None)),
                            createArrayTypeNode(createKeywordTypeNode(SyntaxKind.NumberKeyword)),
                        ]),
                    ),
                ]),
                true,
            ),
        ]);

        assert.deepStrictEqual(generator.createSchemaFromNodes([node]), {
            $schema: "http://json-schema.org/draft-07/schema#",
            type: "object",
            properties: {
                a: { type: "string" },
                b: {
                    type: "object",
                    properties: {
                        c: {
                            anyOf: [
                                { type: "string", const: "x" },
                                { type: "array", items: { type: "number" } },
                            ],
                        },
                    },
                    required: ["c"],
                    additionalProperties: false,
                },
            },
            required: ["a"],
            additionalProperties: false,
            definitions: {},
        });
    });
});
