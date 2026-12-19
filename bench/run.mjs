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
                    totalMs: ok ? median(passes.map((pass) => pass.totalMs)) : undefined,
                    requestCount: metrics?.requestCount,
                    bytesReceived: metrics?.bytesReceived,
                },
            ];
        }),
    );
}

function succeededOnBoth([base, head]) {
    return [...head.keys()].filter((name) => base.has(name) && !base.get(name).error && !head.get(name).error);
}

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

const ms = (value) => (value === undefined ? "-" : `${value.toFixed(1)} ms`);
const fixed = (value) => (value === undefined ? "-" : value.toFixed(1));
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

// Error messages and names go into table cells, where a pipe ends the cell and `<` can start HTML.
function cell(text) {
    return String(text).split("\n")[0].replaceAll("|", "\\|").replaceAll("<", "&lt;");
}

function table(header, rows) {
    return [header, header.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");
}

// GitHub renders a Markdown table inside <details> only after a blank line.
function details(summary, body) {
    return `<details><summary>${summary}</summary>\n\n${body}\n\n</details>`;
}

// A quote ends a Mermaid string, and backticks start Markdown strings in Mermaid labels.
const chartText = (text) => text.replace(/["`]/g, "");

function barChart(title, entries) {
    const max = Math.max(...entries.map(([, value]) => value));
    return [
        "```mermaid",
        "xychart-beta",
        `    title "${chartText(title)}"`,
        `    x-axis [${entries.map(([label]) => `"${chartText(label)}"`).join(", ")}]`,
        `    y-axis "ms" 0 --> ${Math.ceil(max * 1.1)}`,
        `    bar [${entries.map(([, value]) => value.toFixed(1)).join(", ")}]`,
        "```",
    ].join("\n");
}

// Pie values must be greater than zero and have at most two decimals.
function pieChart(title, entries) {
    return [
        "```mermaid",
        `pie title ${chartText(title)}`,
        ...entries
            .map(([label, value]) => [label, Math.round(value * 100) / 100])
            .filter(([, value]) => value > 0)
            .map(([label, value]) => `    "${chartText(label)}" : ${value}`),
        "```",
    ].join("\n");
}

const counted = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function environmentSection(result) {
    const [base, head] = result.targets;
    const requested = result.options.base === base.version ? "" : ` (\`${result.options.base}\`)`;
    const headState = [result.git.localChanges && "with local changes", result.buildSkipped && "not rebuilt"]
        .filter(Boolean)
        .join(", ");
    const ran = [
        ...result.workloads.map((workload) =>
            workload === "vega-lite"
                ? `vega-lite with ${counted(result.options.rounds, "round", "rounds")} of ${result.options.iterations} iterations`
                : `fixtures with ${counted(result.options.fixturePasses, "pass", "passes")}`,
        ),
        ...(result.options.profile ? ["profiles"] : []),
    ];
    const { node, platform, cpu } = result.environment;

    return [
        table(
            ["target", "version", "typescript"],
            [
                ["base", `${base.version}${requested}`, base.typescript],
                ["head", `${head.version}${headState ? `, ${headState}` : ""}`, head.typescript],
            ],
        ),
        `Node.js ${node}, ${platform}, ${cpu}`,
        `Ran: ${ran.join(", ")}`,
    ];
}

function vegaLiteSection(result) {
    const [baseTarget, headTarget] = result.targets;
    const [base, head] = result.summaries.vegaLite;
    const blocks = ["## vega-lite"];

    if (base.totalMs && head.totalMs) {
        blocks.push(
            barChart("vega-lite totalMs, median of the rounds", [
                [`base ${baseTarget.version}`, base.totalMs.median],
                [`head ${headTarget.version}`, head.totalMs.median],
            ]),
        );
    }

    blocks.push(
        table(
            ["time", "base", "head", "change", "verdict"],
            [
                ...phases.map((phase) => [
                    phase,
                    range(base[phase]),
                    range(head[phase]),
                    change(base[phase]?.median, head[phase]?.median),
                    verdict(base[phase], head[phase]),
                ]),
                [
                    "first iteration (cold) totalMs",
                    ms(base.coldMs),
                    ms(head.coldMs),
                    change(base.coldMs, head.coldMs),
                    "",
                ],
            ],
        ),
    );

    if (result.targets.some((target) => target.metrics)) {
        const value = (summary, name) => summary.metrics?.[name];
        const row = (label, name, format) => [
            label,
            format(value(base, name)),
            format(value(head, name)),
            change(value(base, name), value(head, name)),
            "",
        ];
        const time = (summary) => value(summary, "serverTimeMs");
        blocks.push(
            table(
                ["compiler", "base", "head", "change", "verdict"],
                [
                    row("requests", "requestCount", number),
                    row("bytes received", "bytesReceived", megabytes),
                    [
                        "compiler time",
                        range(time(base)),
                        range(time(head)),
                        change(time(base)?.median, time(head)?.median),
                        verdict(time(base), time(head)),
                    ],
                ],
            ),
        );
    }

    if (base.hash && head.hash) {
        blocks.push(`Output: ${base.hash === head.hash ? "same schema" : "different schema"} on base and head.`);
    }

    const errors = result.targets.flatMap((target, index) =>
        result.summaries.vegaLite[index].errors.map((error) => [target.name, cell(error)]),
    );
    if (errors.length) blocks.push(details("Errors", table(["target", "error"], errors)));

    return blocks;
}

function fixtureOutcome(base, head) {
    if (base.error && head.error) return "failed on both";
    if (base.error) return "failed on base only";
    if (head.error) return "failed on head only";
    return base.hash === head.hash ? "same output" : "different output";
}

const outcomes = ["same output", "different output", "failed on base only", "failed on head only", "failed on both"];

function fixturesSection(result) {
    const [baseTarget, headTarget] = result.targets;
    const [baseTable, headTable] = result.targets.map((target) => summarizeFixtures(result.raw.fixtures[target.name]));
    const fixtures = [...headTable.keys()].map((name) => {
        const base = baseTable.get(name);
        const head = headTable.get(name);
        return { name, base, head, outcome: fixtureOutcome(base, head) };
    });
    const count = (outcome) => fixtures.filter((fixture) => fixture.outcome === outcome).length;
    const comparable = fixtures.filter((fixture) => !fixture.base.error && !fixture.head.error);
    const sum = (target, key) =>
        target.metrics || key !== "requestCount"
            ? comparable.reduce((total, fixture) => total + fixture[target.name][key], 0)
            : undefined;
    const time = [sum(baseTarget, "totalMs"), sum(headTarget, "totalMs")];
    const requests = [sum(baseTarget, "requestCount"), sum(headTarget, "requestCount")];

    const summaryRows = [
        ["folders that ran", fixtures.length],
        ["same output on both", count("same output")],
        ["different output", count("different output")],
        ["failed on base", fixtures.filter((fixture) => fixture.base.error).length],
        ["failed on head", fixtures.filter((fixture) => fixture.head.error).length],
        ["total time of comparable fixtures, base", ms(time[0])],
        ["total time of comparable fixtures, head", ms(time[1])],
        ["total time change", change(...time)],
    ];
    if (result.targets.some((target) => target.metrics)) {
        summaryRows.push(
            ["requests of comparable fixtures, base", number(requests[0])],
            ["requests of comparable fixtures, head", number(requests[1])],
            ["requests change", change(...requests)],
        );
    }

    const slowdown = (fixture) =>
        fixture.base.totalMs && fixture.head.totalMs !== undefined
            ? (fixture.head.totalMs - fixture.base.totalMs) / fixture.base.totalMs
            : -Infinity;
    const sorted = [...fixtures].sort((a, b) => slowdown(b) - slowdown(a) || a.name.localeCompare(b.name));
    const different = fixtures.filter((fixture) => fixture.outcome === "different output");
    const errors = fixtures.flatMap((fixture) =>
        [
            ["base", fixture.base],
            ["head", fixture.head],
        ]
            .filter(([, entry]) => entry.error)
            .map(([target, entry]) => [cell(fixture.name), target, cell(entry.error)]),
    );

    const blocks = [
        "## fixtures",
        table(["fixtures", "value"], summaryRows),
        pieChart(
            "Fixture outcomes",
            outcomes.map((outcome) => [outcome, count(outcome)]),
        ),
    ];
    if (comparable.length) {
        blocks.push(
            barChart("Total time of comparable fixtures", [
                [`base ${baseTarget.version}`, time[0]],
                [`head ${headTarget.version}`, time[1]],
            ]),
        );
    }
    blocks.push(
        details(
            "All fixtures",
            table(
                ["fixture", "base totalMs", "head totalMs", "change", "base requests", "head requests", "outcome"],
                sorted.map(({ name, base, head, outcome }) => [
                    cell(name),
                    fixed(base.totalMs),
                    fixed(head.totalMs),
                    change(base.totalMs, head.totalMs),
                    number(base.requestCount),
                    number(head.requestCount),
                    outcome,
                ]),
            ),
        ),
    );
    if (different.length) {
        blocks.push(details("Different output", different.map((fixture) => `- ${cell(fixture.name)}`).join("\n")));
    }
    if (errors.length) blocks.push(details("Errors", table(["fixture", "target", "error"], errors)));

    return blocks;
}

function profilesSection(result) {
    const share = (profile, group) => `${((profile.groups[group] / profile.totalUs) * 100).toFixed(1)}%`;

    return [
        "## Profiles",
        ...result.profiles.map((profile) =>
            pieChart(
                `Self time of ${profile.target} in ms`,
                groups.map((group) => [group, profile.groups[group] / 1000]),
            ),
        ),
        table(
            ["group", ...result.profiles.map((profile) => profile.target)],
            groups.map((group) => [group, ...result.profiles.map((profile) => share(profile, group))]),
        ),
    ];
}

function notesSection(result) {
    const [base, head] = result.targets;
    const notes = [];

    if (result.summaries.vegaLite) {
        notes.push(
            "vega-lite times are the median of the per-round medians, with the range of the round medians in parentheses. A change counts as faster or slower only when the two ranges do not overlap.",
        );
        if (result.options.rounds === 1) notes.push("With one round there is no noise estimate.");
    }
    if (base.typescript.split(".")[0] !== head.typescript.split(".")[0]) {
        notes.push(
            "The targets use different major versions of TypeScript, which do different work while creating the program. Only totalMs is comparable.",
        );
    } else if (base.typescript !== head.typescript) {
        notes.push(
            "The typescript versions differ because the base install resolves its dependency range freshly, while the head uses the lockfile.",
        );
    }
    if (result.fixturesSkipped) {
        notes.push(
            "The fixtures were skipped because the base has no compiler metrics. Use `--workload fixtures` to run them.",
        );
    }
    if (result.raw.fixtures) {
        notes.push(
            "Fixture times come from one process per target and follow the load of the machine, so they only show large differences.",
            "A fixture fails when the generator throws. The fixture folders belong to the head, so an older version may not support what they test. Totals and the time chart use only the comparable fixtures, which succeeded on both targets.",
        );
    }
    if (result.summaries.vegaLite && result.targets.every((target) => target.metrics)) {
        notes.push(
            "Bytes include file paths, so the base, which is installed in a deeper folder, receives slightly more with identical code.",
        );
    }
    if (result.profiles) {
        notes.push(
            `Each profile covers one vega-lite process with ${profileIterations} iterations, including module loading, the cold iteration, schema hashing and the forced garbage collections. CPU time of the compiler process is not part of it. The \`.cpuprofile\` and \`.profile.txt\` files are in the results folder, with line numbers of the compiled JavaScript in \`dist\`.`,
        );
    }

    return notes.length ? [details("Notes", notes.map((note) => `- ${note}`).join("\n"))] : [];
}

function renderReport(result) {
    const [base, head] = result.targets;

    return (
        [
            `# Benchmark: ${base.version} (base) against ${head.version} (head)`,
            ...environmentSection(result),
            ...(result.summaries.vegaLite ? vegaLiteSection(result) : []),
            ...(result.raw.fixtures ? fixturesSection(result) : []),
            ...(result.profiles ? profilesSection(result) : []),
            ...notesSection(result),
        ].join("\n\n") + "\n"
    );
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

if (workloads.includes("fixtures")) {
    raw.fixtures = {};
    for (const target of targets) {
        console.error(`fixtures: ${target.name}`);
        const start = performance.now();
        raw.fixtures[target.name] = runChild(target, { ...job, workload: "fixtures", metrics: target.metrics });
        raw.fixtures[target.name].durationMs = performance.now() - start;
    }
    summaries.fixtureTimes = fixtureTimes(targets.map((target) => summarizeFixtures(raw.fixtures[target.name])));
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

if (options.profile) {
    result.profiles = targets.map((target) => {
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
        return { target: target.name, totalUs: summary.totalUs, groups: summary.groups };
    });
    writeResult();
}

const markdown = renderReport(result);
fs.writeFileSync(path.join(resultsDir, "report.md"), markdown);
console.log(markdown);
console.error(`Results in ${path.relative(root, resultsDir)}`);
