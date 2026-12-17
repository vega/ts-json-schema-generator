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
// Under CodSpeed there is no job: the target is the checkout, which the workflow builds beforehand.
const job = underCodSpeed ? { dir: root, root } : JSON.parse(process.argv[2]);

// Everything measured comes from the target. The parser rejects a program that was created by another copy of
// `typescript`, so the runner must not import `typescript` itself.
const require = createRequire(path.join(job.dir, "package.json"));
const target = require(job.dir);
const stringify = require("safe-stable-stringify");

function attempt(fn) {
    try {
        return fn();
    } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
    }
}

function run(config) {
    globalThis.gc();
    const start = performance.now();
    const program = target.createProgram(config);
    const programEnd = performance.now();

    try {
        const schema = target.createGenerator({ ...config, tsProgram: program }).createSchema(config.type);
        const end = performance.now();
        const hash = createHash("sha256").update(stringify(schema)).digest("hex").slice(0, 16);

        return { programMs: programEnd - start, schemaMs: end - programEnd, totalMs: end - start, hash };
    } finally {
        program.dispose?.();
    }
}

function count(config, api) {
    const program = target.createProgram(config, api);

    try {
        api.resetTimingInfo();
        target.createGenerator({ ...config, tsProgram: program }).createSchema(config.type);
        const { requestCount, bytesReceived, serverTimeMs } = api.getTimingInfo().totals;

        return { requestCount, bytesReceived, serverTimeMs };
    } finally {
        program.dispose();
    }
}

function withMetricsApi(fn) {
    const api = new target.tsApi.API({ collectTiming: true });

    try {
        return fn(api);
    } finally {
        api.close();
    }
}

function vegaLiteConfig() {
    return {
        ...target.DEFAULT_CONFIG,
        path: path.join(job.root, "node_modules/vega-lite/src/index.ts"),
        type: "TopLevelSpec",
        encodeRefs: false,
        skipTypeCheck: true,
    };
}

function fixtureFolders() {
    const base = path.join(job.root, "test/valid-data");
    return fs
        .readdirSync(base, { withFileTypes: true })
        .filter(
            (entry) =>
                entry.isDirectory() &&
                fs
                    .readdirSync(path.join(base, entry.name))
                    .some((file) => file.endsWith(".ts") && !file.endsWith(".test.ts")),
        )
        .map((entry) => ({
            name: entry.name,
            config: {
                ...target.DEFAULT_CONFIG,
                path: path.join(base, entry.name, "!(*.test).ts"),
                type: "*",
                skipTypeCheck: true,
            },
        }));
}

function vegaLite() {
    const config = vegaLiteConfig();
    const iterations = Array.from({ length: job.iterations }, () => attempt(() => run(config)));

    if (!job.metrics) {
        return { iterations };
    }

    const metrics = withMetricsApi((api) => {
        attempt(() => count(config, api));
        return attempt(() => count(config, api));
    });

    return { iterations, metrics };
}

function fixtures() {
    const folders = fixtureFolders();
    const pass = () => folders.map(({ config }) => attempt(() => run(config)));

    pass();
    const passes = Array.from({ length: job.fixturePasses }, pass);
    const metrics = job.metrics
        ? withMetricsApi((api) => folders.map(({ config }) => attempt(() => count(config, api))))
        : undefined;

    return {
        fixtures: folders.map(({ name }, index) => ({
            name,
            passes: passes.map((results) => results[index]),
            metrics: metrics?.[index],
        })),
    };
}

function createSchema(config) {
    const program = target.createProgram(config);

    try {
        return target.createGenerator({ ...config, tsProgram: program }).createSchema(config.type);
    } finally {
        program.dispose();
    }
}

function parseShard(spec = "0/1") {
    const [index, count] = spec.split("/").map(Number);
    if (!Number.isInteger(index) || !Number.isInteger(count) || index < 0 || index >= count) {
        throw new Error(`"${spec}" is not a shard, use <index>/<count> such as 0/5`);
    }
    return { index, count };
}

// The shard of a scenario depends only on its name, so adding a fixture does not move the others. vega-lite takes
// about as long as all fixtures of a shard together, so it gets shard 0 to itself.
function shardOf(name, count) {
    if (count === 1 || name === "vega-lite") return 0;
    return 1 + (createHash("sha256").update(name).digest().readUInt32BE(0) % (count - 1));
}

// Simulation counts instructions instead of time, so each scenario is measured once. Mirrors what
// @codspeed/tinybench-plugin does for each task.
async function measureWithCodSpeed() {
    if (codspeed.getInstrumentMode() !== "analysis") {
        throw new Error("Only the CodSpeed simulation and memory modes are supported");
    }

    const { InstrumentHooks } = codspeed;
    const file = codspeed.getCallingFile(0);
    const shard = parseShard(process.argv[2]);
    const scenarios = [
        { name: "vega-lite", config: vegaLiteConfig() },
        ...fixtureFolders().map(({ name, config }) => ({ name: `fixtures/${name}`, config })),
    ].filter(({ name }) => shardOf(name, shard.count) === shard.index);

    codspeed.setupCore();

    for (const { name, config } of scenarios) {
        const uri = `${file}::${name}`;
        const t0 = performance.now();
        // One unmeasured run is enough: the V8 flags of the simulation turn the optimizing compilers off, so
        // codspeed.optimizeFunction would only add six more runs.
        createSchema(config);
        const t1 = performance.now();

        // The generator caches per checker, so the measured run needs a program that no earlier run has used.
        const program = target.createProgram(config);
        const t2 = performance.now();
        let t3, t4, t5;
        try {
            globalThis.gc();
            t3 = performance.now();
            await codspeed.wrapWithRootFrame(async () => {
                InstrumentHooks.startBenchmark();
                target.createGenerator({ ...config, tsProgram: program }).createSchema(config.type);
                t4 = performance.now();
                InstrumentHooks.stopBenchmark();
                InstrumentHooks.setExecutedBenchmark(process.pid, uri);
            })();
            t5 = performance.now();
        } finally {
            program.dispose();
        }

        console.log(
            `[CodSpeed] ${InstrumentHooks.isInstrumented() ? "Measured" : "Checked"} ${uri} (TEMP warm-up ${Math.round(t1 - t0)} ms, program ${Math.round(t2 - t1)} ms, gc ${Math.round(t3 - t2)} ms, measured ${Math.round(t4 - t3)} ms, stop ${Math.round(t5 - t4)} ms)`,
        );
    }

    codspeed.teardownCore();
}

if (underCodSpeed) {
    try {
        await measureWithCodSpeed();
    } finally {
        target.closeDefaultApi();
    }
} else {
    let result;
    try {
        result = job.workload === "fixtures" ? fixtures() : vegaLite();
    } finally {
        target.closeDefaultApi?.();
    }

    process.stdout.write(JSON.stringify(result));
}
