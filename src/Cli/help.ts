import { styleText } from "node:util";
import type { CliOption } from "./options.js";
import { options } from "./options.js";

const BIN = "ts-json-schema-generator";

const EXAMPLES = [
    `${BIN} --path src/types.ts --type MyType`,
    `${BIN} -p 'src/**/*.ts' -p other/types.ts -t Foo Bar -o schema.json`,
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

function heading(text: string): string {
    return styleText("bold", text);
}

export function help(): string {
    const rows = Object.entries<CliOption>(options).map(([name, option]) => [label(name, option), describe(option)]);
    const width = Math.max(...rows.map(([left]) => left.length));
    const flags = rows.map(([left, right]) => `  ${left.padEnd(width)}  ${right}`);

    return [
        "Generate JSON schema from your Typescript sources",
        "",
        `${heading("Usage:")} ${BIN} [options]`,
        "",
        heading("Options:"),
        ...flags,
        "",
        heading("Examples:"),
        ...EXAMPLES.map((example) => `  ${example}`),
    ].join("\n");
}
