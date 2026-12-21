import assert from "node:assert";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it } from "node:test";
import { transformSync } from "esbuild";
import { rollup } from "rollup";
import { build } from "vite";
import { createGenerator } from "../../factory/generator.js";
import jsonSchemaLoader from "../../src/Macro/loader.js";
import { jsonSchema } from "../../src/Macro/macro.js";
import { jsonSchemaPlugin } from "../../src/Macro/plugin.js";
import { transformMacros } from "../../src/Macro/transform.js";
import type { Schema } from "../../src/Schema/Schema.js";

const fixture = resolve("test/macro/fixture");
const entry = resolve(fixture, "main.ts");

function createSchema(file: string, type: string): Schema {
    using generator = createGenerator({
        path: resolve(fixture, file),
        type,
        skipTypeCheck: true,
        // The tsconfig.json that is nearest to the fixture, which the macro uses by default.
        tsconfig: resolve("test/tsconfig.json"),
    });
    return generator.createSchema(type);
}

function transformFixture(file: string) {
    const fileName = resolve(fixture, file);
    return transformMacros(readFileSync(fileName, "utf8"), fileName);
}

async function bundleWithVite(input: string): Promise<string> {
    const result = await build({
        configFile: false,
        root: fixture,
        logLevel: "silent",
        plugins: [jsonSchemaPlugin()],
        build: { write: false, minify: false, lib: { entry: input, formats: ["es"] } },
    });
    const [first] = Array.isArray(result) ? result : [result];
    assert.ok(first && "output" in first);

    return first.output[0].code;
}

async function importCode(code: string): Promise<object> {
    const module: unknown = await import(`data:text/javascript,${encodeURIComponent(code)}`);
    assert.ok(typeof module === "object" && module);

    return { ...module };
}

const bundlers: Record<string, () => Promise<string>> = {
    async rollup() {
        const bundle = await rollup({
            input: entry,
            plugins: [
                // Rollup does not read TypeScript. The macro is replaced before the types are gone, although this
                // plugin comes first.
                { name: "types", transform: (code: string) => transformSync(code, { loader: "ts" }).code },
                jsonSchemaPlugin(),
            ],
        });
        const { output } = await bundle.generate({ format: "es" });
        await bundle.close();

        return output[0].code;
    },

    vite: () => bundleWithVite(entry),
};

for (const [name, bundle] of Object.entries(bundlers)) {
    it(`replaces jsonSchema<T>() with the schema of T in a ${name} bundle`, async () => {
        assert.deepStrictEqual(await importCode(await bundle()), {
            sameLine: [
                // A named type gives the schema that `createSchema` gives for its name.
                createSchema("types.ts", "User"),
                {
                    $schema: "http://json-schema.org/draft-07/schema#",
                    type: "array",
                    items: { type: "string" },
                    definitions: {},
                },
            ],
            severalLines: {
                $schema: "http://json-schema.org/draft-07/schema#",
                type: "object",
                properties: { id: { type: "string" } },
                required: ["id"],
                additionalProperties: false,
                definitions: {},
            },
            shadowed: "not the macro",
        });
    });
}

it("leaves the text of a file that Vite imports with ?raw as it is", async () => {
    // Vite gives the plugin a module that exports the text, under the name of the file.
    const bundled = await importCode(await bundleWithVite(resolve(fixture, "raw.ts")));

    assert.deepStrictEqual(bundled, { default: readFileSync(entry, "utf8") });
});

// webpack and Rspack are not installed, so this is their contract for a loader and not a build with them.
it("gives webpack and Rspack the schemas, the files to watch and the source map of the loader before", () => {
    const sourceMap = { version: 3 };
    const dependencies: string[] = [];
    let output: unknown[] = [];

    jsonSchemaLoader.call(
        {
            resourcePath: entry,
            getOptions: () => ({}),
            addDependency: (file) => dependencies.push(file),
            callback: (...result) => {
                output = result;
            },
        },
        readFileSync(entry, "utf8"),
        sourceMap,
    );

    const [error, code, map] = output;
    assert.strictEqual(error, null);
    assert.ok(
        typeof code === "string" && code.includes('"city"') && !code.includes("schemaOf<string[]>()"),
        String(code),
    );
    assert.strictEqual(map, sourceMap);
    assert.ok(dependencies.includes(resolve(fixture, "address.ts")), dependencies.join());
});

it("keeps every line as long as it was, so that the result needs no source map", () => {
    const lines = readFileSync(entry, "utf8").split("\n");
    const result = transformFixture("main.ts");

    assert.ok(result);
    assert.deepStrictEqual(
        result.code
            .split("\n")
            .slice(0, lines.length)
            .map((line) => line.length),
        lines.map((line) => line.length),
    );
});

it("reports the files that the schemas came from, for the bundler to watch", () => {
    const sources = transformFixture("main.ts")?.dependencies.filter((dependency) => dependency.startsWith(fixture));

    // The file itself is not one of them: Vite would see a module that imports itself and would not reload the page.
    assert.deepStrictEqual(sources?.sort(), [resolve(fixture, "address.ts"), resolve(fixture, "types.ts")]);
});

it("uses the project that a tsconfig.json refers to, like the one of create-vite", () => {
    const result = transformFixture("references/main.ts");

    // The type is imported through the `paths` of the project.
    assert.ok(result?.code.includes('"city"'), result?.code);
    assert.ok(result?.dependencies.includes(resolve(fixture, "references/tsconfig.app.json")));
});

it("remembers the schemas of a file until a file that their types come from changes", (t) => {
    const directory = realpathSync.native(mkdtempSync(join(tmpdir(), "tsjsg-")));
    t.after(() => rmSync(directory, { force: true, recursive: true }));

    // A change is seen by the time of the file, and a file that is as new as the transform is not remembered.
    function write(file: string, content: string, secondsAgo: number): void {
        const time = new Date(Date.now() - secondsAgo * 1000);
        writeFileSync(join(directory, file), content);
        utimesSync(join(directory, file), time, time);
    }

    write("tsconfig.json", "{}", 60);
    for (const file of ["main.ts", "types.ts", "address.ts"]) {
        write(file, readFileSync(resolve(fixture, file), "utf8"), 60);
    }

    const fileName = join(directory, "main.ts");
    const code = readFileSync(fileName, "utf8");
    const first = transformMacros(code, fileName);

    assert.ok(first && !first.code.includes('"zip"'), first?.code);
    assert.strictEqual(transformMacros(code, fileName), first);

    // main.ts imports types.ts, which imports address.ts.
    write("address.ts", "export interface Address {\n    city: string;\n    zip: string;\n}\n", 30);

    assert.ok(transformMacros(code, fileName)?.code.includes('"zip"'));
});

const rejected: Record<string, [reason: string, message: RegExp]> = {
    "generic.ts": [
        "a type that uses a type parameter, whose schema would accept everything",
        /depends on a type parameter/,
    ],
    "missing.ts": ["a type of a module that was not found, whose schema would accept everything", /was not found/],
    "passed.ts": [
        "jsonSchema that is passed on, whose calls would only fail when the code runs",
        /cannot be passed on/,
    ],
    "arguments.ts": ["a call without a type argument", /takes one type argument/],
    "short.ts": ["a call that is shorter than its replacement, which would move the code after it", /too short/],
};

for (const [file, [reason, message]] of Object.entries(rejected)) {
    it(`rejects ${reason}`, () => {
        assert.throws(() => transformFixture(file), message);
    });
}

it("leaves a file that only uses the types of the macro as it is", () => {
    assert.strictEqual(transformFixture("types-only.ts"), undefined);
});

it("throws from a call that was not replaced, instead of giving a validator no schema", () => {
    assert.throws(() => jsonSchema<string>(), /was not replaced with a schema/);
});

it("rejects code that another plugin has changed, whose positions are not the ones of the file", () => {
    assert.throws(() => transformMacros(`\n${readFileSync(entry, "utf8")}`, entry), /is not the content of the file/);
});

it("replaces jsonSchema<T>() in the files that Node.js loads with --import", () => {
    // The package is resolved by its name, so this also needs `npm run build`.
    const { stdout, stderr } = spawnSync(
        process.execPath,
        ["--import", "ts-json-schema-generator/register", resolve(fixture, "node.mts")],
        { encoding: "utf8" },
    );

    assert.ok(stdout, stderr);
    assert.deepStrictEqual(JSON.parse(stdout), createSchema("address.ts", "Address"));
});

it("resolves the entry points of the package, and the files that could be imported before it had an exports map", () => {
    for (const specifier of [
        "macro",
        "plugin",
        "loader",
        "dist",
        "dist/factory",
        "dist/src/Config",
        "dist/src/Config.js",
        "dist/index.d.ts",
        "src/Config.ts",
        "package.json",
    ]) {
        require.resolve(`ts-json-schema-generator/${specifier}`);
    }
});
