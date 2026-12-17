import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import type { Config } from "../Config.js";
import { options } from "./options.js";

/**
 * The command line cannot be used as it was given. Reported without a stack trace.
 */
export class UsageError extends Error {}

export type Command = { action: "help" } | { action: "version" } | { action: "generate"; config: Config; out?: string };

function findConfigFile(searchPath: string): string | undefined {
    for (let directory = searchPath; ; directory = dirname(directory)) {
        const fileName = join(directory, "tsconfig.json");

        if (existsSync(fileName)) {
            return fileName;
        }

        if (dirname(directory) === directory) {
            return undefined;
        }
    }
}

function choice<T extends string>(name: string, value: string, choices: readonly T[]): T {
    if (!choices.includes(value as T)) {
        throw new UsageError(
            `Invalid value "${value}" for --${name}. Choices: ${choices.map((item) => `"${item}"`).join(", ")}`,
        );
    }

    return value as T;
}

function parseValues(argv: string[]) {
    try {
        return parseArgs({ args: argv, options, allowPositionals: true, allowNegative: true });
    } catch (error) {
        if (error instanceof Error && "code" in error && String(error.code).startsWith("ERR_PARSE_ARGS_")) {
            // The message of an unknown option goes on to explain how to pass positionals that start with a dash.
            throw new UsageError(error.message.replace(/\. To specify a positional[^]*/, ""));
        }

        throw error;
    }
}

export function parse(argv: string[]): Command {
    const { values, positionals } = parseValues(argv);

    if (values.help) {
        return { action: "help" };
    }

    if (values.version) {
        return { action: "version" };
    }

    return {
        action: "generate",
        out: values.out,
        config: {
            minify: values.minify,
            path: positionals.length ? positionals : undefined,
            tsconfig: values.tsconfig ?? findConfigFile(process.cwd()),
            type: values.type,
            schemaId: values.id,
            expose: choice("expose", values.expose, options.expose.choices),
            topRef: values["top-ref"],
            jsDoc: choice("jsDoc", values.jsDoc, options.jsDoc.choices),
            markdownDescription: values["markdown-description"],
            fullDescription: values["full-description"],
            sortProps: !values.unstable,
            strictTuples: values["strict-tuples"],
            skipTypeCheck: !values["type-check"],
            encodeRefs: values["ref-encode"],
            extraTags: values["validation-keywords"] ?? [],
            // `undefined` would replace the default of the config, and only `false` closes the objects.
            additionalProperties: values["additional-properties"] ?? false,
            discriminatorType: choice(
                "discriminator-type",
                values["discriminator-type"],
                options["discriminator-type"].choices,
            ),
            functions: choice("functions", values.functions, options.functions.choices),
        },
    };
}
