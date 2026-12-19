import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const groups = [
    "generator",
    "waiting for the compiler",
    "typescript package",
    "other dependencies",
    "Node.js internals",
    "native code",
    "garbage collector",
    "other",
];

const typescriptApi = /\/node_modules\/typescript\/dist\/api\//;

function location(url, lineNumber, root) {
    if (!url) return "(native)";
    let file = url;
    if (url.startsWith("file:")) {
        file = path.relative(root, fileURLToPath(url)).replaceAll("\\", "/");
        file = file.replace(/^.*\/node_modules\//, "node_modules/");
    }
    return `${file}:${lineNumber + 1}`;
}

/**
 * Summarizes a `.cpuprofile` of one runner process. `targetDir` is the package directory of the target, so that its
 * compiled code counts as the generator even when it is installed under `node_modules`.
 */
export function summarizeProfile(file, targetDir, root) {
    const profile = JSON.parse(fs.readFileSync(file, "utf8"));
    const dist = pathToFileURL(path.join(targetDir, "dist")).href.toLowerCase() + "/";
    const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
    const parents = new Map();
    for (const node of profile.nodes) {
        for (const child of node.children ?? []) {
            parents.set(child, node);
        }
    }

    const self = new Map();
    profile.samples.forEach((id, index) => self.set(id, (self.get(id) ?? 0) + (profile.timeDeltas[index] ?? 0)));
    const totalUs = [...self.values()].reduce((sum, us) => sum + us, 0);

    const isGenerator = (node) => node.callFrame.url.toLowerCase().startsWith(dist);

    // The sync client blocks in `readSync`, whose blocked time is the self time of the native frames below it, and in
    // `Atomics.wait`, which has no frame of its own and shows up as the self time of `sleep` in `syncChannel.js`.
    const waiting = new Set();
    const stack = profile.nodes.filter((node) => !parents.has(node.id));
    while (stack.length) {
        const node = stack.pop();
        const parent = parents.get(node.id);
        const { functionName, url } = node.callFrame;
        if (
            parent &&
            (waiting.has(parent.id) ||
                (functionName === "readSync" && typescriptApi.test(parent.callFrame.url)) ||
                (functionName === "sleep" && url.endsWith("/node_modules/typescript/dist/api/syncChannel.js")))
        ) {
            waiting.add(node.id);
        }
        stack.push(...(node.children ?? []).map((id) => nodes.get(id)));
    }

    function group(node) {
        const { url, functionName } = node.callFrame;
        if (isGenerator(node)) return "generator";
        if (waiting.has(node.id)) return "waiting for the compiler";
        if (url.includes("/node_modules/typescript/")) return "typescript package";
        if (url.includes("/node_modules/")) return "other dependencies";
        if (url.startsWith("node:")) return "Node.js internals";
        if (functionName === "(garbage collector)") return "garbage collector";
        if (!url) return "native code";
        return "other";
    }

    const byGroup = new Map(groups.map((name) => [name, 0]));
    const selfByFunction = new Map();
    const inclusive = new Map();
    const keys = new Map(
        profile.nodes.map(({ id, callFrame }) => [
            id,
            `${callFrame.functionName || "(anonymous)"} ${location(callFrame.url, callFrame.lineNumber, root)}`,
        ]),
    );

    for (const node of profile.nodes) {
        const us = self.get(node.id);
        if (!us) continue;

        const name = group(node);
        const key = keys.get(node.id);
        byGroup.set(name, byGroup.get(name) + us);
        selfByFunction.set(key, (selfByFunction.get(key) ?? 0) + us);

        const seen = new Set();
        for (let current = node; current; current = parents.get(current.id)) {
            const currentKey = keys.get(current.id);
            if (!isGenerator(current) || seen.has(currentKey)) continue;
            seen.add(currentKey);
            inclusive.set(currentKey, (inclusive.get(currentKey) ?? 0) + us);
        }
    }

    const share = (us) => `${((us / totalUs) * 100).toFixed(1).padStart(5)}%`;
    const list = (map, limit) =>
        [...map]
            .filter(([, us]) => us > 0)
            .sort((a, b) => b[1] - a[1])
            .slice(0, limit)
            .map(([name, us]) => `${share(us)} ${(us / 1000).toFixed(0).padStart(7)} ms  ${name}`)
            .join("\n");

    const text = [
        `Total ${(totalUs / 1000).toFixed(0)} ms in ${profile.samples.length} samples.`,
        `Line numbers refer to the compiled JavaScript. CPU time of the compiler process is not included.`,
        "",
        "Self time by group",
        list(byGroup, groups.length),
        "",
        "Functions with the most self time",
        list(selfByFunction, 30),
        "",
        "Generator functions with the most inclusive time",
        list(inclusive, 30),
        "",
    ].join("\n");

    return { totalUs, groups: Object.fromEntries(byGroup), text };
}
