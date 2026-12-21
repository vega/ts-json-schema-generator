import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { parseArgs } from "node:util";

const root = path.resolve(import.meta.dirname, "..");
const cache = path.join(root, "bench/.cache");
const usage = "Usage: npm run bench -- [version or dist-tag] [--runs <count>] [--filter <text>]";

function fail(message) {
    console.error(message);
    process.exit(1);
}

function parseOptions() {
    let parsed;
    try {
        parsed = parseArgs({
            allowPositionals: true,
            options: { runs: { type: "string", default: "5" }, filter: { type: "string", default: "" } },
        });
    } catch (error) {
        fail(`${error.message}\n${usage}`);
    }

    const [base = "next", ...rest] = parsed.positionals;
    const runs = Number(parsed.values.runs);
    // The version becomes part of a command line that runs in a shell.
    if (rest.length || !/^[\w.-]+$/.test(base) || !Number.isInteger(runs) || runs < 1) {
        fail(usage);
    }

    return { base, runs, filter: parsed.values.filter };
}

// npm is a .cmd file on Windows, which only a shell can start. The output goes to stderr, so that stdout has only the
// report.
function shell(command, cwd) {
    if (spawnSync(command, { cwd, shell: true, stdio: ["ignore", 2, 2] }).status !== 0) {
        fail(`"${command}" failed`);
    }
}

const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

function describe(dir, version) {
    const typescript = createRequire(path.join(dir, "package.json")).resolve("typescript/package.json");

    return {
        dir,
        version: version ?? read(path.join(dir, "package.json")).version,
        typescript: read(typescript).version,
    };
}

function measure(target, options) {
    console.error(`Measuring ${target.version}`);
    const job = JSON.stringify({ dir: target.dir, runs: options.runs, filter: options.filter });
    const result = spawnSync(process.execPath, ["--expose-gc", path.join(import.meta.dirname, "runner.mjs"), job], {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "inherit"],
    });

    if (result.status !== 0) {
        fail(`The runner failed for ${target.version}`);
    }
    return new Map(JSON.parse(result.stdout).map((scenario) => [scenario.name, scenario]));
}

function change(base, head) {
    if (!base || head === undefined) {
        return "-";
    }
    const percent = ((head - base) / base) * 100;
    return `${percent > 0 ? "+" : ""}${percent.toFixed(1)}%`;
}

const time = (scenario) => (scenario.error ? "failed" : scenario.ms.toFixed(1));

function line(name, base, head) {
    const cells = [name, time(base), time(head), change(base.ms, head.ms), base.requests ?? "-", head.requests ?? "-"];

    return `| ${cells.join(" | ")} |`;
}

function report(options, base, head) {
    const rows = [...head.results.values()].map((scenario) => ({
        name: scenario.name,
        base: base.results.get(scenario.name),
        head: scenario,
    }));
    const ok = rows.filter((row) => !row.base.error && !row.head.error);
    // Versions on TypeScript 6 have no request counts.
    const total = (side, key) =>
        ok.every((row) => row[side][key] !== undefined) ? ok.reduce((sum, row) => sum + row[side][key], 0) : undefined;
    const totals = (side) => ({ ms: total(side, "ms"), requests: total(side, "requests") });

    const notes = [];
    for (const { name, base: a, head: b } of rows) {
        if (a.error) {
            notes.push(`- ${name} failed on base: ${a.error}`);
        }
        if (b.error) {
            notes.push(`- ${name} failed on head: ${b.error}`);
        }
        if (!a.error && !b.error && a.hash !== b.hash) {
            notes.push(`- ${name} gives a different schema`);
        }
        if (a.requests !== undefined && b.requests !== undefined && a.requests !== b.requests) {
            notes.push(`- ${name} goes from ${a.requests} to ${b.requests} requests`);
        }
    }

    return [
        `# Benchmark: ${base.version} (base) against ${head.version} (head)`,
        `Node.js ${process.version} on ${process.platform} ${process.arch}, typescript ${base.typescript} (base) and ${head.typescript} (head).`,
        `Times are in ms: the median with \`--runs ${options.runs}\` after one warm-up run, including the creation of the program. Requests are the compiler requests of creating the schema.`,
        ...(notes.length ? [notes.join("\n")] : []),
        [
            "| benchmark | base ms | head ms | change | base requests | head requests |",
            "| --- | --- | --- | --- | --- | --- |",
            line(`total of the ${ok.length} that ran on both`, totals("base"), totals("head")),
            ...rows.map((row) => line(row.name, row.base, row.head)),
        ].join("\n"),
    ].join("\n\n");
}

const options = parseOptions();

fs.mkdirSync(cache, { recursive: true });
// Without a package.json here, npm would look for one in the parent folders and install into the repository.
fs.writeFileSync(path.join(cache, "package.json"), JSON.stringify({ private: true }));
shell(`npm install ts-json-schema-generator@${options.base} --no-audit --no-fund`, cache);
shell("npm run build", root);

// `--dirty` marks a checkout with uncommitted changes, which is the usual case while working on a fix.
const git = spawnSync("git", ["describe", "--always", "--dirty", "--exclude=*"], { cwd: root, encoding: "utf8" });
const commit = git.stdout?.trim();
const base = describe(path.join(cache, "node_modules/ts-json-schema-generator"));
const head = describe(root, `checkout ${commit || "at an unknown commit"}`);

for (const target of [base, head]) {
    target.results = measure(target, options);
}
if (!head.results.size) {
    fail(`No benchmark has "${options.filter}" in its name`);
}

console.log(report(options, base, head));
