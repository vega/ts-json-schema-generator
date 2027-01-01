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

function getProp(schema: Definition, ...path: string[]): Definition {
    let current = schema;
    for (const key of path) {
        const next = current.properties?.[key];
        assert.ok(next !== undefined && typeof next !== "boolean", `Expected object schema at property "${key}"`);
        current = next;
    }
    return current;
}

function assertCompiles(schema: Definition): void {
    new Ajv().compile(schema);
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

    it("resolves nested indexed access refs for paths and components under expose: all", () => {
        const opts: Partial<Config> = { skipTypeCheck: true, topRef: false, expose: "all" };

        const pathsSchema = generateFromVfs([["/openapi.ts", openApiSource]], "paths", opts);
        assert.strictEqual(
            getProp(pathsSchema, "/root/getQueryParam", "query", "a").$ref,
            "#/definitions/Record%3Cstring%2Cnever%3E",
        );
        assert.strictEqual(
            getProp(pathsSchema, "/root/getQueryParam", "query", "b").$ref,
            "#/definitions/Record%3Cstring%2Cnever%3E",
        );
        assert.strictEqual(
            getProp(pathsSchema, "/root/getQueryParam", "query", "c").$ref,
            "#/definitions/Record%3Cstring%2Cnever%3E",
        );
        assert.strictEqual(getProp(pathsSchema, "/root/getQueryParam", "query", "d").description, "Format: date-time");
        assert.strictEqual(pathsSchema.definitions?.components, undefined);
        assertCompiles(pathsSchema);

        const componentsSchema = generateFromVfs([["/openapi.ts", openApiSource]], "components", opts);
        for (const key of ["a", "b", "c"]) {
            assert.strictEqual(
                getProp(componentsSchema, "schemas", "recordTest.89e6481d", key).$ref,
                "#/definitions/Record%3Cstring%2Cnever%3E",
            );
        }
        assertCompiles(componentsSchema);
    });

    it("supports recursive schema entries and sibling never properties under expose: all", () => {
        const treeSource = `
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
        const treeSchema = generateFromVfs([["/tree.ts", treeSource]], "paths", { topRef: false, expose: "all" });
        assert.strictEqual(getProp(treeSchema, "root", "value").type, "string");
        const childItems = getProp(treeSchema, "root", "children").items;
        assert.ok(childItems !== undefined && typeof childItems !== "boolean" && !Array.isArray(childItems));
        assert.ok(typeof childItems.$ref === "string" && childItems.$ref.startsWith("#/definitions/"));
        assert.strictEqual(treeSchema.definitions?.components, undefined);
        assertCompiles(treeSchema);

        const neverSiblingSource = `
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
                fromOpenApi: OpenApiComponents["schemas"]["proto.LockRequest"];
            }
        `;
        const neverSchema = generateFromVfs([["/never.ts", neverSiblingSource]], "MyObject", {
            skipTypeCheck: true,
            topRef: false,
            expose: "all",
        });
        assert.deepStrictEqual(getProp(neverSchema, "fromOpenApi", "roomId"), {
            type: "number",
            description: "Room identifier",
        });
        assertCompiles(neverSchema);
    });

    it("resolves imported interfaces, declaration merging, and imported base inheritance", () => {
        const remoteFile = `
            export interface RemoteBase {
                inheritedLabel: string;
            }
            export interface RemoteComponents {
                schemas: { Item: { leaf: RemoteComponents["extra"]["label"] } };
            }
            export interface RemoteComponents {
                extra: { label: string };
            }
            export interface Merged {
                a: string;
            }
            export interface Merged {
                b: Merged["a"];
            }
        `;
        const importerFile = `
            import type { Merged, RemoteBase, RemoteComponents } from "./remote";
            export interface Child extends RemoteBase {
                ownValue: number;
            }
            export interface UsesImport {
                item: RemoteComponents["schemas"]["Item"];
                mergedA: Merged["a"];
                mergedB: Merged["b"];
                inherited: Child["inheritedLabel"];
                own: Child["ownValue"];
            }
        `;

        const schema = generateFromVfs(
            [
                ["/importer.ts", importerFile],
                ["/remote.ts", remoteFile],
            ],
            "UsesImport",
            { topRef: false, expose: "none" },
        );

        assert.strictEqual(getProp(schema, "item", "leaf").type, "string");
        assert.strictEqual(getProp(schema, "mergedA").type, "string");
        assert.strictEqual(getProp(schema, "mergedB").type, "string");
        assert.strictEqual(getProp(schema, "inherited").type, "string");
        assert.strictEqual(getProp(schema, "own").type, "number");
    });

    it("resolves recursive chained types, value-merged aliases, and numeric/computed keys", () => {
        const source = `
            type Box = { child: Box; leaf: string };
            export const MergedValue = { key: "v" };
            export type MergedValue = { key: string };
            const COMPUTED_KEY = "computed";
            const SYM = Symbol("sym");
            export interface IndexedKeys {
                [SYM]: boolean;
                [COMPUTED_KEY]: string;
                0: { label: string };
            }
            export interface MyObject {
                chained: Box["child"]["leaf"];
                fromMerged: MergedValue["key"];
                fromComputed: IndexedKeys["computed"];
                fromNumeric: IndexedKeys[0];
                nestedNumeric: IndexedKeys[0]["label"];
            }
        `;

        const schema = generateFromVfs([["/keys.ts", source]], "MyObject", { topRef: false, expose: "none" });
        assert.strictEqual(getProp(schema, "chained").type, "string");
        assert.strictEqual(getProp(schema, "fromMerged").type, "string");
        assert.strictEqual(getProp(schema, "fromComputed").type, "string");
        assert.deepStrictEqual(getProp(schema, "fromNumeric", "label"), { type: "string" });
        assert.strictEqual(getProp(schema, "nestedNumeric").type, "string");
    });

    it("falls back for classes, @hidden declarations, index signatures, and dynamic/union chained access", () => {
        const source = `
            /** @hidden */
            type HiddenAlias = { secret: string };
            /** @hidden */
            interface HiddenInterface { secret: number }
            export class SampleClass { label: string; }
            type Dict = { known: number; [key: string]: number | string };
            interface DynamicOuter { [key: string]: { leaf: string } }
            interface UnionOuter { a: { leaf: string }; b: { leaf: number } }
            interface MixedKeys { a: string; [key: number]: number; [key: string]: string | number }
            export interface MyObject {
                fromClass: SampleClass["label"];
                fromHiddenAlias?: HiddenAlias["secret"];
                fromHiddenInterface?: HiddenInterface["secret"];
                dictKnown: Dict["known"];
                dictDynamic: Dict["other"];
                dynamicNested: DynamicOuter["anyKey"]["leaf"];
                unionNested: UnionOuter["a" | "b"]["leaf"];
                mixedUnion: MixedKeys["a" | number];
            }
        `;

        const schema = generateFromVfs([["/fallbacks.ts", source]], "MyObject", { topRef: false, expose: "none" });
        assert.strictEqual(getProp(schema, "fromClass").type, "string");
        assert.strictEqual(schema.properties?.fromHiddenAlias, undefined);
        assert.strictEqual(schema.properties?.fromHiddenInterface, undefined);
        assert.strictEqual(getProp(schema, "dictKnown").type, "number");
        assert.deepStrictEqual(getProp(schema, "dictDynamic").type, ["number", "string"]);
        assert.strictEqual(getProp(schema, "dynamicNested").type, "string");
        assert.deepStrictEqual(getProp(schema, "unionNested").type, ["string", "number"]);
        assert.deepStrictEqual(getProp(schema, "mixedUnion").type, ["string", "number"]);
    });

    it("terminates on direct cycles, cyclic heritage/aliases, and unresolved bases under skipTypeCheck", () => {
        const cycleSource = `
            export interface BadCycle {
                a: BadCycle["a"];
                b: BadCycle["c"];
                c: BadCycle["b"];
            }
        `;
        const cycleSchema = generateFromVfs([["/cycle.ts", cycleSource]], "BadCycle", {
            skipTypeCheck: true,
            topRef: false,
            expose: "export",
        });
        assert.strictEqual(cycleSchema.type, "object");

        const heritageSource = `
            interface RealBase { ok: string }
            interface WithMissingBase extends MissingBase, RealBase { local: number }
            interface CyclicA extends CyclicB { a: string }
            interface CyclicB extends CyclicA { b: number }
            interface WithCyclicAndReal extends CyclicA, RealBase {}
            type AliasLoopA = AliasLoopB;
            type AliasLoopB = AliasLoopA;
            interface WithCyclicAlias extends AliasLoopA, RealBase {}
            export interface MyObject {
                fromReal: WithMissingBase["ok"];
                fromCyclic: CyclicA["b"];
                fromAfterCyclicHeritage: WithCyclicAndReal["ok"];
                fromAfterCyclicAlias: WithCyclicAlias["ok"];
            }
        `;
        const heritageSchema = generateFromVfs([["/heritage.ts", heritageSource]], "MyObject", {
            skipTypeCheck: true,
            topRef: false,
            expose: "none",
        });
        assert.strictEqual(getProp(heritageSchema, "fromReal").type, "string");
        assert.strictEqual(getProp(heritageSchema, "fromCyclic").type, "number");
        assert.strictEqual(getProp(heritageSchema, "fromAfterCyclicHeritage").type, "string");
        assert.strictEqual(getProp(heritageSchema, "fromAfterCyclicAlias").type, "string");
    });

    it("falls back for optional chained access, boolean keys, and unbound generic parameters under skipTypeCheck", () => {
        const source = `
            interface OptionalOuter { sub?: { leaf: string } }
            interface Simple { a: string }
            interface GenericBox<T> { value: T }
            export interface MyObject {
                optionalChained?: OptionalOuter["sub"]["leaf"];
                boolKey?: Simple[true];
                unbound: GenericBox["value"];
            }
        `;

        const schema = generateFromVfs([["/invalid-fallbacks.ts", source]], "MyObject", {
            skipTypeCheck: true,
            topRef: false,
            expose: "none",
        });
        assert.strictEqual(schema.type, "object");
        assert.strictEqual(schema.properties?.boolKey, undefined);
        assert.deepStrictEqual(getProp(schema, "unbound"), { description: "Failed to correctly infer type" });
    });
});
