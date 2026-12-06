import assert from "node:assert";
import { it } from "node:test";
import { createFileSystemWithLib } from "typescript/fs";
import { API } from "typescript/sync";
import { createGenerator } from "../../factory/generator";
import type { Config } from "../../src/Config";

it("Can generate a schema from a vfs", () => {
    const tsInterface = `
    /**
     * This is a sample interface
     */
    export interface SampleInterface {
        /** This is a name */
        name: string;
    }
    `;

    // The files of the program only exist in memory. Only the default library is read from the file system.
    using api = new API();
    const snapshot = api.createSnapshot({
        fileSystem: createFileSystemWithLib([["/schema.ts", tsInterface]]),
        createPrograms: [{ rootFiles: ["/schema.ts"], compilerOptions: {} }],
    });
    const [program] = snapshot.operation.createdPrograms;

    const schemaConfig: Config = { path: "/schema.ts", tsProgram: program };
    using generator = createGenerator(schemaConfig);

    const result = generator.createSchema();
    assert.deepStrictEqual(result, {
        $ref: "#/definitions/SampleInterface",
        $schema: "http://json-schema.org/draft-07/schema#",
        definitions: {
            SampleInterface: {
                additionalProperties: false,
                description: "This is a sample interface",
                properties: {
                    name: {
                        description: "This is a name",
                        type: "string",
                    },
                },
                required: ["name"],
                type: "object",
            },
        },
    });
});
