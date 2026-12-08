import Ajv from "ajv";
import assert from "node:assert";
import { describe, it } from "node:test";
import { createGenerator } from "../../factory/generator.js";
import { tsApi, tsFs } from "../../index.js";
import type { Config } from "../../src/Config.js";
import type { Definition } from "../../src/Schema/Definition.js";

function generateFromVfs(files: [string, string][], typeName: string, extraConfig: Partial<Config> = {}): Definition {
    using api = new tsApi.API();
    using snapshot = api.createSnapshot({
        fileSystem: tsFs.createFileSystemWithLib(files),
        createPrograms: [{ rootFiles: files.map(([name]) => name), compilerOptions: {} }],
    });
    const [program] = snapshot.operation.createdPrograms;
    using generator = createGenerator({
        path: files[0][0],
        tsProgram: program,
        ...extraConfig,
    });
    return generator.createSchema(typeName);
}

describe("IndexedAccessTypeNodeParser - circular interface refs", () => {
    const openApiSource = `
        export interface paths {
            "/root/getQueryParam": {
                query: components["schemas"]["recordTest.89e6481d"];
                date: components["schemas"]["Date.8c67fa4a"];
            };
        }

        export interface components {
            schemas: {
                "recordTest.89e6481d": {
                    a: components["schemas"]["Record<string,string>.992e92f3"];
                    b: components["schemas"]["Record<any,any>.992e92f3"];
                    c: components["schemas"]["Record<string,never>.992e92f3"];
                    /** Format: date-time */
                    d: string;
                };
                "Record<string,string>.992e92f3": Record<string, never>;
                "Record<any,any>.992e92f3": Record<string, never>;
                "Record<string,never>.992e92f3": Record<string, never>;
                /** Format: date-time */
                "Date.8c67fa4a": string;
            };
        }
    `;

    it("resolves nested indexed access refs under expose: all without leaking components", () => {
        const schema = generateFromVfs([["/openapi.ts", openApiSource]], "paths", {
            skipTypeCheck: true,
            topRef: false,
            expose: "all",
        });

        const pathProps = schema.properties as Record<string, Definition>;
        const query = (pathProps["/root/getQueryParam"].properties as Record<string, Definition>).query;
        const queryProps = query.properties as Record<string, Definition>;

        assert.strictEqual(queryProps.a.$ref, "#/definitions/Record%3Cstring%2Cnever%3E");
        assert.strictEqual(queryProps.b.$ref, "#/definitions/Record%3Cstring%2Cnever%3E");
        assert.strictEqual(queryProps.c.$ref, "#/definitions/Record%3Cstring%2Cnever%3E");
        assert.strictEqual(queryProps.d.description, "Format: date-time");
        assert.strictEqual(schema.definitions?.components, undefined);

        const ajv = new Ajv();
        ajv.compile(schema);
    });

    it("resolves nested indexed access refs when generating the components interface directly", () => {
        const schema = generateFromVfs([["/openapi.ts", openApiSource]], "components", {
            skipTypeCheck: true,
            topRef: false,
            expose: "all",
        });

        const schemas = (schema.properties as Record<string, Definition>).schemas;
        const recordTest = (schemas.properties as Record<string, Definition>)["recordTest.89e6481d"];
        const recordProps = recordTest.properties as Record<string, Definition>;

        assert.strictEqual(recordProps.a.$ref, "#/definitions/Record%3Cstring%2Cnever%3E");
        assert.strictEqual(recordProps.b.$ref, "#/definitions/Record%3Cstring%2Cnever%3E");
        assert.strictEqual(recordProps.c.$ref, "#/definitions/Record%3Cstring%2Cnever%3E");

        const ajv = new Ajv();
        ajv.compile(schema);
    });

    it("supports recursive self-referencing schema entries inside an indexed interface", () => {
        const source = `
            export interface components {
                schemas: {
                    TreeNode: {
                        value: string;
                        children?: components["schemas"]["TreeNode"][];
                    };
                };
            }
            export interface paths {
                root: components["schemas"]["TreeNode"];
            }
        `;

        const schema = generateFromVfs([["/tree.ts", source]], "paths", {
            topRef: false,
            expose: "all",
        });

        const root = (schema.properties as Record<string, Definition>).root;
        const rootProps = root.properties as Record<string, Definition>;
        const childItems = rootProps.children.items as Definition;

        assert.strictEqual(rootProps.value.type, "string");
        assert.ok(typeof childItems.$ref === "string" && childItems.$ref.startsWith("#/definitions/"));
        assert.strictEqual(schema.definitions?.components, undefined);

        const ajv = new Ajv();
        ajv.compile(schema);
    });

    it("resolves indexed access through imported interfaces and declaration merging", () => {
        const componentsFile = `
            export interface RemoteComponents {
                schemas: {
                    Item: {
                        leaf: RemoteComponents["extra"]["label"];
                    };
                };
            }
            export interface RemoteComponents {
                extra: {
                    label: string;
                };
            }
            export interface Merged {
                a: string;
            }
            export interface Merged {
                b: Merged["a"];
            }
        `;
        const importerFile = `
            import type { Merged, RemoteComponents } from "./components";
            export interface UsesImport {
                item: RemoteComponents["schemas"]["Item"];
                mergedA: Merged["a"];
                mergedB: Merged["b"];
            }
        `;

        const schema = generateFromVfs(
            [
                ["/importer.ts", importerFile],
                ["/components.ts", componentsFile],
            ],
            "UsesImport",
            { topRef: false, expose: "none" },
        );

        const props = schema.properties as Record<string, Definition>;
        const itemProps = props.item.properties as Record<string, Definition>;

        assert.strictEqual(itemProps.leaf.type, "string");
        assert.strictEqual(props.mergedA.type, "string");
        assert.strictEqual(props.mergedB.type, "string");
    });

    it("terminates without stack overflow on direct cyclic indexed properties under skipTypeCheck", () => {
        const source = `
            export interface BadCycle {
                a: BadCycle["a"];
                b: BadCycle["c"];
                c: BadCycle["b"];
            }
        `;

        const schema = generateFromVfs([["/cycle.ts", source]], "BadCycle", {
            skipTypeCheck: true,
            topRef: false,
            expose: "export",
        });

        assert.strictEqual(schema.type, "object");
    });

    it("resolves chained indexed access revisiting the same recursive type with different keys", () => {
        const source = `
            type Box = {
                child: Box;
                leaf: string;
            };
            export interface MyObject {
                value: Box["child"]["leaf"];
            }
        `;

        const schema = generateFromVfs([["/box.ts", source]], "MyObject", {
            topRef: false,
            expose: "none",
        });

        const props = schema.properties as Record<string, Definition>;
        assert.strictEqual(props.value.type, "string");
    });

    it("resolves indexed access on value-merged type aliases and interfaces with sibling never properties", () => {
        const source = `
            export const MergedValue = { key: "v" };
            export type MergedValue = { key: string };

            export interface OpenApiComponents {
                schemas: {
                    "proto.LockRequest": {
                        /** Room identifier */
                        roomId: number;
                    };
                };
                responses: never;
                parameters: never;
            }

            export interface MyObject {
                fromMerged: MergedValue["key"];
                fromOpenApi: OpenApiComponents["schemas"]["proto.LockRequest"];
            }
        `;

        const schema = generateFromVfs([["/merged.ts", source]], "MyObject", {
            skipTypeCheck: true,
            topRef: false,
            expose: "all",
        });

        const props = schema.properties as Record<string, Definition>;
        assert.strictEqual(props.fromMerged.type, "string");
        const openApiProps = props.fromOpenApi.properties as Record<string, Definition>;
        assert.deepStrictEqual(openApiProps.roomId, {
            type: "number",
            description: "Room identifier",
        });

        const ajv = new Ajv();
        ajv.compile(schema);
    });
});
