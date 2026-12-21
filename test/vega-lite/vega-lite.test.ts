import assert from "node:assert";
import fs from "node:fs";
import { it } from "node:test";
import stringify from "safe-stable-stringify";
import { API } from "typescript/sync";
import { createFormatter } from "../../factory/formatter.js";
import { createGenerator } from "../../factory/generator.js";
import { createParser } from "../../factory/parser.js";
import { createProgram } from "../../factory/program.js";
import type { CompletedConfig } from "../../src/Config.js";
import { DEFAULT_CONFIG } from "../../src/Config.js";
import { SchemaGenerator } from "../../src/SchemaGenerator.js";
import path from "node:path";

const config: CompletedConfig = {
    ...DEFAULT_CONFIG,
    path: `node_modules/vega-lite/src/index.ts`,
    type: "TopLevelSpec",
    encodeRefs: false,
    skipTypeCheck: true,
};

it("vega-lite - schema", async () => {
    using generator = createGenerator(config);
    const schema = generator.createSchema(config.type);
    const schemaFile = path.resolve("test", "vega-lite", "schema.json");

    if (process.env.UPDATE_SCHEMA) {
        await fs.promises.writeFile(schemaFile, stringify(schema, null, 2) + "\n", "utf8");
    }

    const vegaLiteSchema = JSON.parse(await fs.promises.readFile(schemaFile, "utf8"));

    assert.deepStrictEqual(schema, vegaLiteSchema);
});

// Every request is a round trip to the compiler process. Raise the limit only for a change that needs more requests.
const MAX_REQUESTS = 1500;

it("vega-lite - compiler requests", () => {
    using api = new API({ collectTiming: true });
    using program = createProgram(config, api);
    using generator = new SchemaGenerator(
        program,
        createParser(program, { ...config, api }),
        createFormatter(config),
        config,
    );

    api.resetTimingInfo();
    generator.createSchema(config.type);
    const { requestCount } = api.getTimingInfo().totals;

    assert.ok(requestCount <= MAX_REQUESTS, `${requestCount} requests, expected at most ${MAX_REQUESTS}`);
});
