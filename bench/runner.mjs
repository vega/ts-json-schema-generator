import { createHash } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const job = JSON.parse(process.argv[2]);

// Everything comes from the target, so the process contains only Node.js and the target's code. The parser rejects a
// program that was created by another copy of `typescript`, so the runner must not import `typescript` itself.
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

function vegaLite() {
    const config = {
        ...target.DEFAULT_CONFIG,
        path: path.join(job.root, "node_modules/vega-lite/src/index.ts"),
        type: "TopLevelSpec",
        encodeRefs: false,
        skipTypeCheck: true,
    };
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
    const base = path.join(job.root, "test/valid-data");
    const folders = fs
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

let result;
try {
    result = job.workload === "fixtures" ? fixtures() : vegaLite();
} finally {
    target.closeDefaultApi?.();
}

process.stdout.write(JSON.stringify(result));
