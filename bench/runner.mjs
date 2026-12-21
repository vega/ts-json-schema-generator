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

function createSchema(config, program) {
    return target.createGenerator({ ...config, tsProgram: program }).createSchema(config.type);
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
        createSchema(config, program);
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
function measureSimulation(uri, config) {
    const { InstrumentHooks } = codspeed;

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
}

// Walltime rounds of a scenario: a few warm-up rounds, then rounds until the budget runs out, within the bounds. The
// budget includes creating the programs, so a shard takes about as long as its scenarios times the budget.
const WALLTIME = { warmUpRounds: 3, minRounds: 5, maxRounds: 50, budgetMs: 2000 };

// Times createSchema on a new program, since the generator caches per checker. Creating the program is not timed.
function timeRound(config) {
    const program = target.createProgram(config);
    try {
        globalThis.gc();
        const start = performance.now();
        codspeed.wrapWithRootFrameSync(() => createSchema(config, program))();
        return performance.now() - start;
    } finally {
        program.dispose();
    }
}

// Mirrors what @codspeed/tinybench-plugin does for each task in walltime mode.
function measureWalltime(name, uri, config) {
    const { InstrumentHooks } = codspeed;

    for (let i = 0; i < WALLTIME.warmUpRounds; i++) {
        timeRound(config);
    }

    const times = [];
    const deadline = performance.now() + WALLTIME.budgetMs;

    InstrumentHooks.startBenchmark();
    const startedAt = InstrumentHooks.currentTimestamp();
    while (times.length < WALLTIME.minRounds || (times.length < WALLTIME.maxRounds && performance.now() < deadline)) {
        times.push(codspeed.msToNs(timeRound(config)));
    }
    const endedAt = InstrumentHooks.currentTimestamp();
    InstrumentHooks.stopBenchmark();
    InstrumentHooks.setExecutedBenchmark(process.pid, uri);
    InstrumentHooks.addMarker(process.pid, codspeed.MARKER_TYPE_BENCHMARK_START, startedAt);
    InstrumentHooks.addMarker(process.pid, codspeed.MARKER_TYPE_BENCHMARK_END, endedAt);

    const sortedTimesNs = times.sort((a, b) => a - b);
    const totalNs = times.reduce((sum, time) => sum + time, 0);
    const meanNs = totalNs / times.length;
    const stdevNs = Math.sqrt(times.reduce((sum, time) => sum + (time - meanNs) ** 2, 0) / (times.length - 1));

    return {
        name,
        uri,
        config: {
            warmup_time_ns: null,
            min_round_time_ns: null,
            max_time_ns: codspeed.msToNs(WALLTIME.budgetMs),
            max_rounds: WALLTIME.maxRounds,
        },
        stats: {
            min_ns: sortedTimesNs[0],
            max_ns: sortedTimesNs.at(-1),
            mean_ns: meanNs,
            stdev_ns: stdevNs,
            ...codspeed.calculateQuantiles({ sortedTimesNs, stdevNs, meanNs }),
            rounds: times.length,
            total_time: totalNs / 1e9,
            iter_per_round: 1,
            warmup_iters: WALLTIME.warmUpRounds,
        },
    };
}

function measureWithCodSpeed() {
    const walltime = codspeed.getInstrumentMode() === "walltime";
    const file = codspeed.getCallingFile(0);
    const shard = parseShard(process.argv[2]);
    const benchmarks = [];

    codspeed.setupCore();

    for (const { name, config } of scenarios()) {
        if (shardOf(name, shard.count) !== shard.index) {
            continue;
        }

        const uri = `${file}::${name}`;
        if (walltime) {
            benchmarks.push(measureWalltime(name, uri, config));
        } else {
            measureSimulation(uri, config);
        }

        console.log(`[CodSpeed] ${codspeed.InstrumentHooks.isInstrumented() ? "Measured" : "Checked"} ${uri}`);
    }

    if (benchmarks.length > 0) {
        codspeed.writeWalltimeResults(benchmarks);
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
