import path from "node:path";
import { isFunctionDeclaration } from "typescript/ast";
import { createParser, createProgram, createTypeParser } from "../../../factory";
import { Context } from "../../../src/NodeParser.js";
import { ObjectType } from "../../../src/Type/ObjectType.js";
import { DEFAULT_CONFIG } from "../../../src/Config.js";
import { describe, it } from "node:test";
import assert from "node:assert";

const SOURCE = path.resolve(__dirname, "./source.ts");

describe("multiple sourceless types shouldn't conflict", () => {
    it("ensure all sourceless types have different ids", () => {
        using program = createProgram({ ...DEFAULT_CONFIG, path: SOURCE, skipTypeCheck: true });
        const parser = createParser(program, DEFAULT_CONFIG);
        const typeParser = createTypeParser(program, DEFAULT_CONFIG, parser);
        const typeChecker = program.getProject().checker;

        // Finds the Typescript function declaration node
        const source = program.getSourceFile(SOURCE);
        const fn = source!.statements[2];
        assert.ok(isFunctionDeclaration(fn));

        // Infers the function return type. There is no node for this type.
        const signature = typeChecker.getSignatureFromDeclaration(fn);
        const inferredReturnType = typeChecker.getReturnTypeOfSignature(signature);

        const returnType = typeParser.createType(inferredReturnType, fn, new Context(fn));

        assert.ok(returnType instanceof ObjectType);

        const ids = [returnType.getId()];

        for (const property of returnType.getProperties()) {
            ids.push(property.getType().getId());
        }

        // Ensures all generated ids are unique
        assert.deepStrictEqual(ids, [...new Set(ids)]);
    });
});
