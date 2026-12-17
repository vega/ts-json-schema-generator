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

function tempDescribeProcesses() {
    for (const pid of fs.readdirSync("/proc").filter((entry) => /^\d+$/.test(entry))) {
        try {
            const cmdline = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").join(" ");
            if (pid === String(process.pid) || cmdline.includes("--api")) {
                console.log(`[TEMP] pid ${pid} exe ${fs.readlinkSync(`/proc/${pid}/exe`)} cmdline ${cmdline}`);
            }
        } catch {
            // The process may have exited.
        }
    }
    console.log(`[TEMP] VALGRIND_OPTS=${process.env.VALGRIND_OPTS}`);
}

// Simulation counts instructions instead of time, so each scenario is measured once. Mirrors what
// @codspeed/tinybench-plugin does for each task.
async function measureWithCodSpeed() {
    if (codspeed.getInstrumentMode() !== "analysis") {
        throw new Error("Only the CodSpeed simulation and memory modes are supported");
    }

    const { InstrumentHooks } = codspeed;
    const file = codspeed.getCallingFile(0);
    const scenarios = [
        { name: "vega-lite", config: vegaLiteConfig(), optimize: true },
        ...fixtureFolders().map(({ name, config }) => ({ name: `fixtures/${name}`, config, optimize: false })),
    ];

    codspeed.setupCore();

    for (const { name, config, optimize } of scenarios) {
        const uri = `${file}::${name}`;
        const t0 = performance.now();
        if (optimize) await codspeed.optimizeFunction(() => createSchema(config));
        const t1 = performance.now();

        // The generator caches per checker, so the measured run needs a program that no earlier run has used.
        const program = target.createProgram(config);
        const t2 = performance.now();
        if (name === "vega-lite") tempDescribeProcesses();
        let t3, t4;
        try {
            globalThis.gc();
            t3 = performance.now();
            await codspeed.wrapWithRootFrame(async () => {
                InstrumentHooks.startBenchmark();
                target.createGenerator({ ...config, tsProgram: program }).createSchema(config.type);
                InstrumentHooks.stopBenchmark();
                InstrumentHooks.setExecutedBenchmark(process.pid, uri);
            })();
            t4 = performance.now();
        } finally {
            program.dispose();
        }
        const t5 = performance.now();

        console.log(
            `[CodSpeed] ${InstrumentHooks.isInstrumented() ? "Measured" : "Checked"} ${uri} (TEMP optimize ${Math.round(t1 - t0)} ms, program ${Math.round(t2 - t1)} ms, gc ${Math.round(t3 - t2)} ms, measured ${Math.round(t4 - t3)} ms, dispose ${Math.round(t5 - t4)} ms)`,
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
