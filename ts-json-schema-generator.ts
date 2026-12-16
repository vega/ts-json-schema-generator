import { Args, Command, Errors, Flags } from "@oclif/core";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import stableStringify from "safe-stable-stringify";
import { createGenerator } from "./factory/generator.js";
import type { Config } from "./src/Config.js";
import { BaseError } from "./src/Error/BaseError.js";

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

export default class Generate extends Command {
    static override summary = "Generate JSON schema from your Typescript sources";

    static override examples = [
        {
            description: "Print the schema of one type",
            command: "<%= config.bin %> --type MyType -- src/types.ts",
        },
        {
            description: "Write the schema of several types from several files",
            command: "<%= config.bin %> -t Foo Bar -o schema.json -- 'src/**/*.ts'",
        },
        {
            description: "Use the files of a tsconfig.json",
            command: "<%= config.bin %> --tsconfig tsconfig.schema.json --type '*'",
        },
    ];

    static override usage = "[FLAGS] [-- PATH...]";

    static override args = {
        path: Args.string({ description: "Source file paths or globs", multiple: true }),
    };

    static override flags = {
        type: Flags.string({ char: "t", description: "Type name(s)", multiple: true }),
        id: Flags.string({ char: "i", description: "$id for generated schema" }),
        tsconfig: Flags.string({ char: "f", description: "Custom tsconfig.json path" }),
        expose: Flags.option({ options: ["all", "none", "export"] as const, default: "export" })({
            char: "e",
            description: "Type exposing",
        }),
        jsDoc: Flags.option({ options: ["none", "basic", "extended"] as const, default: "extended" })({
            char: "j",
            description: "Read JSDoc annotations",
        }),
        "markdown-description": Flags.boolean({
            description: "Generate `markdownDescription` in addition to `description`",
            default: false,
        }),
        "full-description": Flags.boolean({
            description: "Include the full raw JSDoc comment as `fullDescription` in the schema",
            default: false,
        }),
        functions: Flags.option({ options: ["fail", "comment", "hide"] as const, default: "comment" })({
            summary: "How to handle functions",
            description:
                "`fail` will throw an error. `comment` will add a comment. `hide` will treat the function like a NeverType or HiddenType.",
        }),
        "discriminator-type": Flags.option({ options: ["json-schema", "open-api"] as const, default: "json-schema" })({
            description: "Discriminator style of discriminated unions",
        }),
        minify: Flags.boolean({ description: "Minify generated schema", default: false }),
        unstable: Flags.boolean({ description: "Do not sort properties", default: false }),
        "strict-tuples": Flags.boolean({ description: "Do not allow additional items on tuples", default: false }),
        "top-ref": Flags.boolean({ description: "Create a top-level $ref definition", default: true, allowNo: true }),
        "type-check": Flags.boolean({
            description: "Run type checks (including tsconfig errors). Skipping them improves performance",
            default: true,
            allowNo: true,
        }),
        "ref-encode": Flags.boolean({ description: "Encode references", default: true, allowNo: true }),
        out: Flags.string({ char: "o", description: "Set the output file (default: stdout)" }),
        "validation-keywords": Flags.string({
            description: "Provide additional validation keywords to include",
            multiple: true,
            multipleNonGreedy: true,
        }),
        "additional-properties": Flags.boolean({
            description: "Allow additional properties for objects with no index signature",
            default: false,
        }),
        version: Flags.boolean({
            char: "V",
            description: "Output the version number",
            // `Flags.version()` prints the platform and the Node.js version as well.
            parse: (_, command) => {
                command.log(command.config.version);
                return command.exit(0);
            },
        }),
        help: Flags.help({ char: "h", description: "Display help" }),
    };

    public async run(): Promise<void> {
        const { args, flags } = await this.parse(Generate);

        const config: Config = {
            minify: flags.minify,
            path: args.path,
            tsconfig: flags.tsconfig ?? findConfigFile(process.cwd()),
            type: flags.type,
            schemaId: flags.id,
            expose: flags.expose,
            topRef: flags["top-ref"],
            jsDoc: flags.jsDoc,
            markdownDescription: flags["markdown-description"],
            fullDescription: flags["full-description"],
            sortProps: !flags.unstable,
            strictTuples: flags["strict-tuples"],
            skipTypeCheck: !flags["type-check"],
            encodeRefs: flags["ref-encode"],
            extraTags: flags["validation-keywords"] ?? [],
            additionalProperties: flags["additional-properties"],
            discriminatorType: flags["discriminator-type"],
            functions: flags.functions,
        };

        using generator = createGenerator(config);
        const schema = generator.createSchema(config.type);

        const stringify = config.sortProps ? stableStringify : JSON.stringify;
        // need as string since TS can't figure out that the string | undefined case doesn't happen
        const schemaString = (config.minify ? stringify(schema) : stringify(schema, null, 2)) as string;

        if (flags.out) {
            mkdirSync(dirname(flags.out), { recursive: true });
            writeFileSync(flags.out, schemaString);
        } else {
            this.log(`${schemaString}\n`);
        }
    }

    /**
     * Prints errors without the prefix and the line wrapping of oclif, which would break up the diagnostics. Everything
     * goes to stderr, so that stdout only ever has the schema.
     */
    protected override catch(error: Error): Promise<void> {
        // `--help` and `--version` exit through an error.
        if (error instanceof Errors.ExitError) {
            return Promise.reject(error);
        }

        // Invalid flags or arguments. Returning normally would make oclif warn in development that nothing was parsed.
        if (error instanceof Errors.CLIError) {
            console.error(error.message);

            return Promise.reject(new Errors.ExitError(1));
        }

        if (error instanceof BaseError) {
            console.error(error.format(process.env.TTY || process.stderr.isTTY));

            if (error.cause) {
                console.error(error.cause);
            }
        } else {
            console.error(error);
        }

        // An exit error would end the process right away, which can cut off many diagnostics on a piped stderr.
        process.exitCode = 1;

        return Promise.resolve();
    }
}
