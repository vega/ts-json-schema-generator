import path from "node:path";
import type { Program } from "typescript/sync";
import { afterAll, expect, test } from "vitest";
// The built package is measured, as users run it. Run `npm run build` first.
import {
    closeDefaultApi,
    createFormatter,
    createGenerator,
    createParser,
    createProgram,
    DEFAULT_CONFIG,
    SchemaGenerator,
    type CompletedConfig,
} from "../dist/index.js";

// An iteration of a large schema takes about a second. Tinybench would otherwise run at least 64 iterations.
const largeRunOptions = { iterations: 10, time: 0, warmupIterations: 1, warmupTime: 0 };
const smallRunOptions = { iterations: 100, time: 0, warmupIterations: 5, warmupTime: 0 };

const vegaLiteConfig: CompletedConfig = {
    ...DEFAULT_CONFIG,
    path: "node_modules/vega-lite/src/index.ts",
    type: "TopLevelSpec",
    encodeRefs: false,
    skipTypeCheck: true,
};

const vegaConfig: CompletedConfig = {
    ...DEFAULT_CONFIG,
    path: "node_modules/vega-typings/types/spec/index.d.ts",
    type: "Spec",
    skipTypeCheck: true,
};

const genericHellConfig: CompletedConfig = {
    ...DEFAULT_CONFIG,
    path: path.join("test", "valid-data", "generic-hell", "main.ts"),
    type: "MyObject",
    skipTypeCheck: true,
};

/** Creates the program, parses the types and formats the schema, like the CLI does. */
function generateSchema(config: CompletedConfig) {
    const generator = createGenerator(config);
    try {
        return generator.createSchema(config.type);
    } finally {
        generator.dispose();
    }
}

// All benchmarks share one compiler process. It starts during the first warmup.
afterAll(() => {
    closeDefaultApi();
});

// createGenerator, createSchema and dispose, as the CLI runs them.
test("createGenerator", async ({ bench }) => {
    expect(Object.keys(generateSchema(vegaLiteConfig).definitions ?? {}).length).toBeGreaterThan(400);
    await bench("vega-lite TopLevelSpec", () => {
        generateSchema(vegaLiteConfig);
    }).run(largeRunOptions);

    expect(Object.keys(generateSchema(vegaConfig).definitions ?? {}).length).toBeGreaterThan(400);
    await bench("vega Spec", () => {
        generateSchema(vegaConfig);
    }).run(largeRunOptions);

    expect(generateSchema(genericHellConfig).definitions).toHaveProperty("MyObject");
    await bench("generic-hell MyObject", () => {
        generateSchema(genericHellConfig);
    }).run(smallRunOptions);
});

// Only the parser and the formatter. The checker caches its lookups, so every iteration needs a new program, which is
// created and disposed outside of the measurement.
test("createSchema", async ({ bench }) => {
    let program: Program | undefined;

    await bench(
        "vega-lite TopLevelSpec without createProgram",
        {
            beforeEach: () => {
                program = createProgram(vegaLiteConfig);
            },
            afterEach: () => {
                program?.dispose();
                program = undefined;
            },
        },
        () => {
            const generator = new SchemaGenerator(
                program!,
                createParser(program!, vegaLiteConfig),
                createFormatter(vegaLiteConfig),
                vegaLiteConfig,
            );
            generator.createSchema(vegaLiteConfig.type);
        },
    ).run(largeRunOptions);
});
