import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { groups, summarizeProfile } from "./profile.mjs";

const root = path.resolve(import.meta.dirname, "..");
const runner = path.join(import.meta.dirname, "runner.mjs");
const allWorkloads = ["vega-lite", "fixtures"];
const listLimit = 20;
const profileIterations = 5;
const versionPattern = /^[\w.-]+$/;

function fail(message) {
    console.error(message);
    process.exit(1);
}

function readJson(file) {
    return JSON.parse(fs.readFileSync(file, "utf8"));
}

function parseOptions() {
    let parsed;
    try {
        parsed = parseArgs({
            allowPositionals: true,
            options: {
                rounds: { type: "string", default: "5" },
                iterations: { type: "string", default: "10" },
                "fixture-passes": { type: "string", default: "2" },
                workload: { type: "string", multiple: true },
                profile: { type: "boolean", default: false },
                "no-build": { type: "boolean", default: false },
            },
        });
    } catch (error) {
        fail(error.message);
    }

    const { values, positionals } = parsed;
    const count = (name, min) => {
        const value = Number(values[name]);
        if (!Number.isInteger(value) || value < min) fail(`--${name} must be an integer of at least ${min}`);
        return value;
    };

    if (positionals.length > 1) fail("Give at most one base version");
    const base = positionals[0] ?? "next";
    // The version is passed to npm, which runs in a shell on Windows.
    if (!versionPattern.test(base)) fail(`"${base}" is not a version or a dist-tag`);

    const workloads = values.workload ?? [];
    for (const workload of workloads) {
        if (!allWorkloads.includes(workload)) fail(`Unknown workload "${workload}", use ${allWorkloads.join(" or ")}`);
    }

    return {
        base,
        rounds: count("rounds", 1),
        // The first iteration is reported as cold and left out of the statistics.
        iterations: count("iterations", 2),
        fixturePasses: count("fixture-passes", 1),
        workloads: [...new Set(workloads)],
        profile: values.profile,
        build: !values["no-build"],
    };
}

// Under `npm run`, npm_execpath is the npm that started the harness. Otherwise Windows can start npm.cmd only through a
// shell. One command string avoids the DEP0190 warning of Node 24 for arguments next to `shell: true`, and every
// argument is a checked version or a fixed flag.
function npm(args, cwd) {
    let result;
    if (process.env.npm_execpath) {
        result = spawnSync(process.execPath, [process.env.npm_execpath, ...args], { cwd, encoding: "utf8" });
    } else if (process.platform === "win32") {
        result = spawnSync(`npm ${args.join(" ")}`, { cwd, encoding: "utf8", shell: true });
    } else {
        result = spawnSync("npm", args, { cwd, encoding: "utf8" });
    }

    if (result.status !== 0) {
        fail(`npm ${args.join(" ")} failed\n${result.error?.message ?? ""}${result.stderr ?? ""}`);
    }

    return result.stdout;
}

function git(args) {
    const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
    return result.status === 0 ? result.stdout.trim() : undefined;
}

function installedVersion(packageFile) {
    try {
        return readJson(packageFile).version;
    } catch {
        return undefined;
    }
}

function installBase(spec) {
    const output = npm(["view", `ts-json-schema-generator@${spec}`, "version", "--json"], root).trim();
    const version = output ? JSON.parse(output) : undefined;
    if (typeof version !== "string" || !versionPattern.test(version)) {
        fail(`"${spec}" does not resolve to exactly one published version`);
    }

    const dir = path.join(root, "bench", ".cache", version);
    const packageDir = path.join(dir, "node_modules", "ts-json-schema-generator");
    const marker = path.join(dir, "installed");

    if (fs.existsSync(marker) && installedVersion(path.join(packageDir, "package.json")) === version) {
        console.error(`Using the cached install of ts-json-schema-generator@${version}`);
        return { version, dir: packageDir };
    }

    console.error(`Installing ts-json-schema-generator@${version}`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    // Without a package.json here, npm would look for one in the parent folders and install into the repository.
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ private: true }) + "\n");
    npm(["install", `ts-json-schema-generator@${version}`, "--no-audit", "--no-fund"], dir);

    if (installedVersion(path.join(packageDir, "package.json")) !== version) fail(`Could not install ${version}`);
    // Written last, so an install that was interrupted after the package itself was extracted is not reused.
    fs.writeFileSync(marker, "");

    return { version, dir: packageDir };
}

function describeTarget(name, dir, version) {
    const pkg = readJson(path.join(dir, "package.json"));
    const typescriptFile = createRequire(path.join(dir, "package.json")).resolve("typescript/package.json");
    const typescriptMajor = Number(/\d+/.exec(pkg.dependencies?.typescript ?? "")?.[0]);

    return { name, dir, version, typescript: readJson(typescriptFile).version, metrics: typescriptMajor >= 7 };
}

function runChild(target, job, nodeOptions = []) {
    const env = { ...process.env };
    delete env.TS_API_TIMING_DIR;

    const result = spawnSync(
        process.execPath,
        ["--expose-gc", ...nodeOptions, runner, JSON.stringify({ dir: target.dir, root, ...job })],
        // The fixtures output grows by about 30 kB per pass, so the default of 1 MB would limit --fixture-passes.
        { cwd: root, env, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 64 * 1024 ** 2 },
    );

    if (result.status !== 0) fail(`The runner failed for ${target.name} (${job.workload})`);

    try {
        return JSON.parse(result.stdout);
    } catch {
        return fail(
            `The runner for ${target.name} (${job.workload}) printed no valid JSON: ${result.stdout.slice(0, 200)}`,
        );
    }
}

function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = sorted.length >> 1;
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function stats(values) {
    return values.length
        ? { median: median(values), min: Math.min(...values), max: Math.max(...values), rounds: values }
        : undefined;
}

const phases = ["programMs", "schemaMs", "totalMs"];

function summarizeVegaLite(rounds) {
    const summary = {};

    for (const phase of phases) {
        summary[phase] = stats(
            rounds
                .map((round) => round.iterations.slice(1).filter((iteration) => !iteration.error))
                .filter((iterations) => iterations.length)
                .map((iterations) => median(iterations.map((iteration) => iteration[phase]))),
        );
    }

    const cold = rounds.map((round) => round.iterations[0]).filter((iteration) => !iteration.error);
    summary.coldMs = cold.length ? median(cold.map((iteration) => iteration.totalMs)) : undefined;

    const metrics = rounds.map((round) => round.metrics).filter((entry) => entry && !entry.error);
    if (metrics.length) {
        summary.metrics = {
            requestCount: median(metrics.map((m) => m.requestCount)),
            bytesReceived: median(metrics.map((m) => m.bytesReceived)),
            serverTimeMs: stats(metrics.map((m) => m.serverTimeMs)),
        };
    }

    const iterations = rounds.flatMap((round) => round.iterations);
    summary.hash = iterations.find((iteration) => !iteration.error)?.hash;
    summary.errors = [
        ...new Set([...iterations, ...rounds.map((round) => round.metrics ?? {})].map((i) => i.error).filter(Boolean)),
    ];

    return summary;
}

function summarizeFixtures(output) {
    return new Map(
        output.fixtures.map(({ name, passes, metrics }) => {
            const error = [...passes, metrics ?? {}].find((entry) => entry.error)?.error;
            const ok = error === undefined;

            return [
                name,
                {
                    error,
                    hash: ok ? passes[0].hash : undefined,
                    programMs: ok ? median(passes.map((pass) => pass.programMs)) : undefined,
                    schemaMs: ok ? median(passes.map((pass) => pass.schemaMs)) : undefined,
                    requestCount: metrics?.requestCount,
                    bytesReceived: metrics?.bytesReceived,
                },
            ];
        }),
    );
}

const ms = (value) => (value === undefined ? "-" : `${value.toFixed(1)} ms`);
const number = (value) => (value === undefined ? "-" : Math.round(value).toLocaleString("en-US"));
const megabytes = (value) => (value === undefined ? "-" : `${(value / 1e6).toFixed(2)} MB`);

function range(entry) {
    if (!entry) return "-";
    if (entry.rounds.length < 2) return ms(entry.median);
    return `${ms(entry.median)} (${ms(entry.min)} to ${ms(entry.max)})`;
}

function change(base, head) {
    if (base === undefined || head === undefined) return "-";
    if (base === 0) return head === 0 ? "0%" : "-";
    const percent = ((head - base) / base) * 100;
    return `${percent >= 0 ? "+" : ""}${percent.toFixed(1)}%`;
}

function verdict(base, head) {
    if (!base || !head) return "-";
    if (base.rounds.length < 2 || head.rounds.length < 2) return "one round, no noise estimate";
    if (head.min > base.max) return "slower";
    if (head.max < base.min) return "faster";
    return "within noise";
}

function capped(lines) {
    const shown = lines.slice(0, listLimit);
    if (lines.length > listLimit) shown.push(`- and ${lines.length - listLimit} more`);
    return shown;
}

function errorLines(targets, errorsByTarget) {
    return targets.flatMap((target) => {
        const errors = errorsByTarget[target.name];
        return errors.length ? [`Errors of ${target.name}:`, "", ...capped(errors.map((e) => `- ${e}`)), ""] : [];
    });
}

function vegaLiteReport(targets, summaries) {
    const [base, head] = summaries;
    const lines = [
        "## vega-lite",
        "",
        "Median of the per-round medians, with the range of the round medians in parentheses.",
        "",
        "| | base | head | change | verdict |",
        "| --- | --- | --- | --- | --- |",
        ...phases.map(
            (phase) =>
                `| ${phase} | ${range(base[phase])} | ${range(head[phase])} | ${change(base[phase]?.median, head[phase]?.median)} | ${verdict(base[phase], head[phase])} |`,
        ),
        `| first iteration (cold) totalMs | ${ms(base.coldMs)} | ${ms(head.coldMs)} | ${change(base.coldMs, head.coldMs)} | |`,
        "",
    ];

    if (targets[0].typescript.split(".")[0] !== targets[1].typescript.split(".")[0]) {
        lines.push(
            "The targets use different major versions of TypeScript, which do different work while creating the program. Only totalMs is comparable.",
            "",
        );
    }

    if (targets.some((target) => target.metrics)) {
        const value = (summary, name) => summary.metrics?.[name];
        const row = (label, name, format) =>
            `| ${label} | ${format(value(base, name))} | ${format(value(head, name))} | ${change(value(base, name), value(head, name))} | |`;
        const time = (summary) => value(summary, "serverTimeMs");
        lines.push(
            "Compiler metrics of one schema creation on a warm session, with the range of compiler time over the rounds:",
            "",
            "| | base | head | change | verdict |",
            "| --- | --- | --- | --- | --- |",
            row("requests", "requestCount", number),
            row("bytes received", "bytesReceived", megabytes),
            `| compiler time | ${range(time(base))} | ${range(time(head))} | ${change(time(base)?.median, time(head)?.median)} | ${verdict(time(base), time(head))} |`,
            "",
        );
        if (targets.every((target) => target.metrics)) {
            lines.push(
                "Bytes include file paths, so the base, which is installed in a deeper folder, receives slightly more with identical code.",
                "",
            );
        }
    }

    if (!targets[0].metrics) lines.push("The base has no compiler metrics, it runs TypeScript in process.", "");

    if (base.hash && head.hash) {
        lines.push(
            base.hash === head.hash
                ? "Output differences: none."
                : "Output differences: the vega-lite schema differs between base and head.",
            "",
        );
    }
    lines.push(...errorLines(targets, { base: base.errors, head: head.errors }));

    return lines;
}

function succeededOnBoth([base, head]) {
    return [...head.keys()].filter((name) => base.has(name) && !base.get(name).error && !head.get(name).error);
}

function fixturesReport(targets, tables) {
    const [base, head] = tables;
    const ok = succeededOnBoth(tables);
    const lines = ["## fixtures", "", `${head.size} fixture folders ran, ${ok.length} succeeded on both targets.`, ""];

    if (targets.every((target) => target.metrics)) {
        const requests = (table) => ok.reduce((total, name) => total + table.get(name).requestCount, 0);
        const changed = ok
            .map((name) => ({ name, base: base.get(name).requestCount, head: head.get(name).requestCount }))
            .filter((entry) => entry.base !== entry.head)
            .sort((a, b) => Math.abs(b.head - b.base) - Math.abs(a.head - a.base));

        lines.push(
            `Compiler requests of schema creation, summed over these fixtures: base ${number(requests(base))}, head ${number(requests(head))} (${change(requests(base), requests(head))}).`,
            "",
        );
        if (changed.length) {
            lines.push(
                `Fixtures whose request count changed (${changed.length}):`,
                "",
                ...capped(
                    changed.map(
                        (entry) =>
                            `- ${entry.name}: ${number(entry.base)} to ${number(entry.head)} (${entry.head - entry.base > 0 ? "+" : ""}${entry.head - entry.base})`,
                    ),
                ),
                "",
            );
        } else {
            lines.push("No fixture changed its request count.", "");
        }
    } else {
        lines.push("The base has no compiler metrics, so request counts are not compared.", "");
    }

    const differing = ok.filter((name) => base.get(name).hash !== head.get(name).hash);
    lines.push(
        differing.length
            ? `Output differences: the schemas of ${differing.length} fixtures differ.`
            : "Output differences: none.",
        "",
        ...(differing.length ? [...capped(differing.map((name) => `- ${name}`)), ""] : []),
    );

    const errors = (table) =>
        [...table].filter(([, entry]) => entry.error).map(([name, entry]) => `${name}: ${entry.error.split("\n")[0]}`);
    lines.push(...errorLines(targets, { base: errors(base), head: errors(head) }));

    return lines;
}

// The fixture times come from one process per target and follow the load of the machine, so they are kept in
// result.json but not reported.
function fixtureTimes(tables) {
    const ok = succeededOnBoth(tables);
    const sum = (table, phase) => ok.reduce((total, name) => total + table.get(name)[phase], 0);

    return Object.fromEntries(
        ["base", "head"].map((name, index) => [
            name,
            { programMs: sum(tables[index], "programMs"), schemaMs: sum(tables[index], "schemaMs") },
        ]),
    );
}

function profileReport(targets, summaries) {
    const share = (summary, group) =>
        summary ? `${((summary.groups[group] / summary.totalUs) * 100).toFixed(1)}%` : "-";

    return [
        "## Profiles",
        "",
        `Self time of one vega-lite process per target with ${profileIterations} iterations. The \`.cpuprofile\` files open in Chrome DevTools and speedscope, and the \`.profile.txt\` files list the top functions. CPU time of the compiler process is not part of the profile. Line numbers refer to the compiled JavaScript in \`dist\`.`,
        "",
        "The profile also contains module loading, the cold iteration, schema hashing and the forced garbage collections.",
        "",
        `| group | ${targets.map((target) => target.name).join(" | ")} |`,
        `| --- | ${targets.map(() => "---").join(" | ")} |`,
        ...groups.map((group) => `| ${group} | ${summaries.map((summary) => share(summary, group)).join(" | ")} |`),
        "",
    ];
}

const options = parseOptions();
const installed = installBase(options.base);

if (options.build) {
    console.error("Building the checkout");
    const build = spawnSync(process.execPath, ["node_modules/typescript/bin/tsc"], { cwd: root, stdio: "inherit" });
    if (build.status !== 0) fail("The build failed");
}

const commit = git(["rev-parse", "HEAD"]);
const localChanges = git(["status", "--porcelain"]);
const targets = [
    describeTarget("base", installed.dir, installed.version),
    describeTarget("head", root, `checkout ${commit?.slice(0, 8) ?? "(unknown commit)"}`),
];
const [baseTarget, headTarget] = targets;

let workloads = options.workloads.length ? options.workloads : allWorkloads;
const fixturesSkipped = !options.workloads.length && !baseTarget.metrics;
if (fixturesSkipped) workloads = workloads.filter((workload) => workload !== "fixtures");

const job = { iterations: options.iterations, fixturePasses: options.fixturePasses };
const raw = {};
const summaries = {};

if (workloads.includes("vega-lite")) {
    raw.vegaLite = { base: [], head: [] };
    for (let round = 0; round < options.rounds; round++) {
        const order = round % 2 === 0 ? [baseTarget, headTarget] : [headTarget, baseTarget];
        for (const target of order) {
            console.error(`vega-lite round ${round + 1}/${options.rounds}: ${target.name}`);
            raw.vegaLite[target.name].push(
                runChild(target, { ...job, workload: "vega-lite", metrics: target.metrics }),
            );
        }
    }
    summaries.vegaLite = targets.map((target) => summarizeVegaLite(raw.vegaLite[target.name]));
}

let fixtureTables;
if (workloads.includes("fixtures")) {
    raw.fixtures = {};
    for (const target of targets) {
        console.error(`fixtures: ${target.name}`);
        const start = performance.now();
        raw.fixtures[target.name] = runChild(target, { ...job, workload: "fixtures", metrics: target.metrics });
        raw.fixtures[target.name].durationMs = performance.now() - start;
    }
    fixtureTables = targets.map((target) => summarizeFixtures(raw.fixtures[target.name]));
    summaries.fixtureTimes = fixtureTimes(fixtureTables);
}

const environment = {
    node: process.version,
    platform: `${process.platform} ${os.release()} ${process.arch}`,
    cpu: `${os.cpus()[0]?.model.trim() ?? "unknown"} (${os.cpus().length} logical CPUs)`,
};

const resultsDir = path.join(root, "bench", "results", new Date().toISOString().replace(/[:.]/g, "-"));
fs.mkdirSync(resultsDir, { recursive: true });
const result = {
    date: new Date().toISOString(),
    options,
    buildSkipped: !options.build,
    environment,
    git: { commit, localChanges: Boolean(localChanges) },
    targets,
    workloads,
    fixturesSkipped,
    summaries,
    raw,
};
const writeResult = () =>
    fs.writeFileSync(path.join(resultsDir, "result.json"), JSON.stringify(result, null, 2) + "\n");
writeResult();

let profiles;
if (options.profile) {
    profiles = targets.map((target) => {
        console.error(`profile: ${target.name}`);
        runChild(target, { iterations: profileIterations, workload: "vega-lite", metrics: false }, [
            "--cpu-prof",
            "--cpu-prof-dir",
            resultsDir,
            "--cpu-prof-name",
            `${target.name}.cpuprofile`,
        ]);
        const summary = summarizeProfile(path.join(resultsDir, `${target.name}.cpuprofile`), target.dir, root);
        fs.writeFileSync(path.join(resultsDir, `${target.name}.profile.txt`), summary.text);
        return summary;
    });
    result.profiles = profiles.map((profile, index) => ({
        target: targets[index].name,
        totalUs: profile.totalUs,
        groups: profile.groups,
    }));
    writeResult();
}

const counted = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const ran = [
    ...workloads.map((workload) =>
        workload === "vega-lite"
            ? `vega-lite with ${counted(options.rounds, "round", "rounds")} of ${options.iterations} iterations`
            : `fixtures with ${counted(options.fixturePasses, "pass", "passes")}`,
    ),
    ...(options.profile ? ["profiles"] : []),
];
const report = [
    `# Benchmark of ts-json-schema-generator ${baseTarget.version} (base) against the checkout (head)`,
    "",
    `- Node.js ${environment.node}, ${environment.platform}, ${environment.cpu}`,
    `- base: ${baseTarget.version}${options.base === baseTarget.version ? "" : ` (requested \`${options.base}\`)`}, typescript ${baseTarget.typescript}`,
    `- head: ${headTarget.version}${localChanges ? " with local changes" : ""}, typescript ${headTarget.typescript}${options.build ? "" : ", not rebuilt (--no-build)"}`,
    `- Ran: ${ran.join(", ")}`,
    "",
];
if (baseTarget.typescript !== headTarget.typescript) {
    report.push(
        baseTarget.typescript.split(".")[0] === headTarget.typescript.split(".")[0]
            ? "The targets use different versions of typescript. The base install resolves its dependency range freshly, while the head uses the lockfile."
            : `The targets use different versions of typescript: base ${baseTarget.typescript}, head ${headTarget.typescript}.`,
        "",
    );
}
if (fixturesSkipped) {
    report.push(
        "The fixtures workload was skipped because the base has no compiler metrics. Use `--workload fixtures` to run it.",
        "",
    );
}
if (summaries.vegaLite) report.push(...vegaLiteReport(targets, summaries.vegaLite));
if (fixtureTables) report.push(...fixturesReport(targets, fixtureTables));
if (profiles) report.push(...profileReport(targets, profiles));

const markdown = report.join("\n");
fs.writeFileSync(path.join(resultsDir, "report.md"), markdown);
console.log(markdown);
console.error(`Results in ${path.relative(root, resultsDir)}`);
