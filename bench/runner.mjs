import codspeed from "@codspeed/core";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// The CodSpeed runner first starts node only to read the V8 flags it needs, then restarts it with them. This exits
// during that first start, so it must run before anything else.
codspeed.tryIntrospect();

const underCodSpeed = codspeed.getInstrumentMode() !== "disabled";
const root = path.resolve(import.meta.dirname, "..");
// Under CodSpeed the target is the checkout, which the workflow builds beforehand, and the argument is the shard.
const job = underCodSpeed ? { dir: root } : JSON.parse(process.argv[2]);

// Everything measured comes from the target. The parser rejects a program that was created by another copy of
// `typescript`, so the runner must not import `typescript` itself.
const require = createRequire(path.join(job.dir, "package.json"));
const target = require(job.dir);
const stringify = require("safe-stable-stringify");

const isInput = (file) => file.endsWith(".ts") && !file.endsWith(".test.ts");

function scenarios() {
    const fixtures = path.join(root, "test/valid-data");

    return [
        {
            name: "vega-lite",
            config: {
                ...target.DEFAULT_CONFIG,
                path: path.join(root, "node_modules/vega-lite/src/index.ts"),
                type: "TopLevelSpec",
                encodeRefs: false,
                skipTypeCheck: true,
            },
        },
        ...fs
            .readdirSync(fixtures, { withFileTypes: true })
            .filter((entry) => entry.isDirectory() && fs.readdirSync(path.join(fixtures, entry.name)).some(isInput))
            .map(({ name }) => ({
                name: `fixtures/${name}`,
                config: {
                    ...target.DEFAULT_CONFIG,
                    path: path.join(fixtures, name, "!(*.test).ts"),
                    type: "*",
                    skipTypeCheck: true,
                },
            })),
    ];
}

// With the session of the program, the generator batches requests like it does for the CLI. Older versions have no
// `getDefaultApi` and ignore `api`.
function createSchema(config, program, api = target.getDefaultApi?.()) {
    return target.createGenerator({ ...config, tsProgram: program, api }).createSchema(config.type);
}

function run(config) {
    globalThis.gc();
    const start = performance.now();
    const program = target.createProgram(config);

    try {
        const schema = createSchema(config, program);
        return { ms: performance.now() - start, schema };
    } finally {
        program.dispose?.();
    }
}

function countRequests(config, api) {
    const program = target.createProgram(config, api);

    try {
        api.resetTimingInfo();
        createSchema(config, program, api);
        return api.getTimingInfo().totals.requestCount;
    } finally {
        program.dispose();
    }
}

function measureForReport() {
    // Versions on TypeScript 6 have no compiler process, so they have no requests to count.
    const api = target.tsApi && new target.tsApi.API({ collectTiming: true });

    try {
        return scenarios()
            .filter(({ name }) => name.includes(job.filter))
            .map(({ name, config }) => {
                try {
                    const warmUp = run(config);
                    const times = Array.from({ length: job.runs }, () => run(config).ms).sort((a, b) => a - b);

                    return {
                        name,
                        ms: times[Math.floor(times.length / 2)],
                        hash: createHash("sha256").update(stringify(warmUp.schema)).digest("hex"),
                        requests: api && countRequests(config, api),
                    };
                } catch (error) {
                    return { name, error: String(error?.message ?? error).split("\n")[0] };
                }
            });
    } finally {
        api?.close();
    }
}

function parseShard(spec = "0/1") {
    const [index, count] = spec.split("/").map(Number);
    if (!Number.isInteger(index) || !Number.isInteger(count) || index < 0 || index >= count) {
        throw new Error(`"${spec}" is not a shard, use <index>/<count> such as 0/5`);
    }
    return { index, count };
}

// The shard of a scenario depends only on its name, so adding a fixture does not move the others. Under CodSpeed,
// vega-lite takes longer than a shard of fixtures, so it gets shard 0 to itself.
function shardOf(name, count) {
    if (count === 1 || name === "vega-lite") {
        return 0;
    }
    return 1 + (createHash("sha256").update(name).digest().readUInt32BE(0) % (count - 1));
}

// Simulation counts instructions instead of time, so each scenario is measured once. Mirrors what
// @codspeed/tinybench-plugin does for each task.
function measureWithCodSpeed() {
    if (codspeed.getInstrumentMode() !== "analysis") {
        throw new Error("Only the CodSpeed simulation and memory modes are supported");
    }

    const { InstrumentHooks } = codspeed;
    const file = codspeed.getCallingFile(0);
    const shard = parseShard(process.argv[2]);

    codspeed.setupCore();

    for (const { name, config } of scenarios()) {
        if (shardOf(name, shard.count) !== shard.index) {
            continue;
        }

        const uri = `${file}::${name}`;
        // One unmeasured run is enough: the V8 flags of the simulation turn the optimizing compilers off, so
        // codspeed.optimizeFunction would only add six more runs.
        run(config);

        // The generator caches per checker, so the measured run needs a program that no earlier run has used.
        const program = target.createProgram(config);
        try {
            globalThis.gc();
            codspeed.wrapWithRootFrameSync(() => {
                InstrumentHooks.startBenchmark();
                createSchema(config, program);
                InstrumentHooks.stopBenchmark();
                InstrumentHooks.setExecutedBenchmark(process.pid, uri);
            })();
        } finally {
            program.dispose();
        }

        console.log(`[CodSpeed] ${InstrumentHooks.isInstrumented() ? "Measured" : "Checked"} ${uri}`);
    }

    codspeed.teardownCore();
}

try {
    if (underCodSpeed) {
        measureWithCodSpeed();
    } else {
        process.stdout.write(JSON.stringify(measureForReport()));
    }
} finally {
    target.closeDefaultApi?.();
}
