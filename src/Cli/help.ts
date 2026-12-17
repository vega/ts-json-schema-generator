import { styleText } from "node:util";
import type { CliOption } from "./options.js";
import { options } from "./options.js";

const BIN = "ts-json-schema-generator";

const EXAMPLES = [
    `${BIN} --type MyType src/types.ts`,
    `${BIN} -t Foo -t Bar -o schema.json 'src/**/*.ts' other/types.ts`,
    `${BIN} --tsconfig tsconfig.schema.json --type '*'`,
];

function label(name: string, option: CliOption): string {
    const short = option.short ? `-${option.short}, ` : "    ";
    const long = option.default === true ? `no-${name}` : name;

    return `${short}--${long}${option.type === "string" ? ` <${option.value}>` : ""}`;
}

function describe(option: CliOption): string {
    if (!option.choices) {
        return option.description;
    }

    const choices = option.choices.map((choice) => `"${choice}"`).join(", ");

    return `${option.description} (choices: ${choices}, default: "${option.default}")`;
}

export function help(): string {
    const rows = [
        ["[path...]", "Source file paths or globs. Without paths, the files of the tsconfig.json are used"],
        ...Object.entries<CliOption>(options).map(([name, option]) => [label(name, option), describe(option)]),
    ];
    const width = Math.max(...rows.map(([left]) => left.length));
    const [argument, ...flags] = rows.map(([left, right]) => `  ${left.padEnd(width)}  ${right}`);
    const heading = (text: string) => styleText("bold", text);

    return [
        "Generate JSON schema from your Typescript sources",
        "",
        `${heading("Usage:")} ${BIN} [options] [path...]`,
        "",
        heading("Arguments:"),
        argument,
        "",
        heading("Options:"),
        ...flags,
        "",
        heading("Examples:"),
        ...EXAMPLES.map((example) => `  ${example}`),
    ].join("\n");
}
