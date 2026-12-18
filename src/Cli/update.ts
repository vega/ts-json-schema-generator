import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { styleText } from "node:util";

const NAME = "ts-json-schema-generator";
const DIST_TAGS = `https://registry.npmjs.org/-/package/${NAME}/dist-tags`;
const DAY = 24 * 60 * 60 * 1000;

interface Cache {
    latest?: string;
    checkedAt?: number;
    noticedAt?: number;
}

/**
 * The script runs with `node -e` in a process of its own, so that the command never waits for the network.
 */
function refreshScript(url: string, file: string): string {
    // JSON.stringify quotes the values for JavaScript, including the backslashes of Windows paths.
    return /* js */ `
const fs = require("node:fs");

fetch(${JSON.stringify(url)}, { signal: AbortSignal.timeout(10000) })
    .then((response) => response.json())
    .then((tags) => {
        const cache = JSON.parse(fs.readFileSync(${JSON.stringify(file)}, "utf8"));
        fs.writeFileSync(${JSON.stringify(file)}, JSON.stringify({ ...cache, latest: tags.latest }));
    })
    .catch(() => {});
`;
}

function cacheFile(): string {
    const candidates = [
        process.env.XDG_CACHE_HOME,
        process.platform === "win32" ? process.env.LOCALAPPDATA : undefined,
    ];
    // An empty or relative value would put the cache into the working directory.
    const directory = candidates.find((candidate) => candidate && isAbsolute(candidate));

    return join(directory ?? join(homedir(), ".cache"), NAME, "update.json");
}

function isNewer(latest: string, current: string): boolean {
    const [a, b] = [latest, current].map((version) => version.split(".").map(Number));
    const index = a.findIndex((part, i) => part !== b[i]);

    return index !== -1 && a[index] > b[index];
}

/**
 * A time that is not a number, or that is in the future, comes from a broken cache or from a clock that was wrong.
 * It must not turn the check off for good.
 */
function isDue(time: unknown, period: number, now: number): boolean {
    return typeof time !== "number" || time > now || now - time > period;
}

/**
 * Tells on stderr that a newer version is on npm, at most once a day. The version comes from a cache that a
 * background process refreshes once a week, so a new version is only mentioned from the next run on.
 *
 * Nothing happens outside of a terminal, in CI, with `NO_UPDATE_NOTIFIER` or for prereleases.
 */
export function notifyUpdate(current: string): void {
    if (!process.stderr.isTTY || process.env.CI || process.env.NO_UPDATE_NOTIFIER || current.includes("-")) {
        return;
    }

    try {
        const file = cacheFile();
        const now = Date.now();
        let cache: Cache = {};

        try {
            const content: unknown = JSON.parse(readFileSync(file, "utf8"));

            if (typeof content === "object" && content !== null) {
                cache = content as Cache;
            }
        } catch {
            // First run.
        }

        const notice =
            typeof cache.latest === "string" &&
            /^\d+\.\d+\.\d+$/.test(cache.latest) &&
            isNewer(cache.latest, current) &&
            isDue(cache.noticedAt, DAY, now);
        const refresh = isDue(cache.checkedAt, 7 * DAY, now);

        if (!notice && !refresh) {
            return;
        }

        // Saved before the notice and the refresh. If the cache cannot be written, the notice is not repeated on
        // every run, and a refresh that fails is not tried again on every run.
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(
            file,
            JSON.stringify({
                ...cache,
                noticedAt: notice ? now : cache.noticedAt,
                checkedAt: refresh ? now : cache.checkedAt,
            }),
        );

        if (notice) {
            console.error(
                styleText("yellow", `${NAME} ${cache.latest} is available, this is ${current}.`, {
                    stream: process.stderr,
                }),
            );
        }

        if (refresh) {
            spawn(process.execPath, ["-e", refreshScript(DIST_TAGS, file)], {
                detached: true,
                stdio: "ignore",
                windowsHide: true,
            })
                // A process that cannot be started emits an error later, which would end the command.
                .on("error", () => {})
                .unref();
        }
    } catch {
        // The notice must never break the command.
    }
}
