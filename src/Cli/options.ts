export interface CliOption {
    type: "string" | "boolean";
    short?: string;
    multiple?: boolean;
    /** A boolean that is `true` by default is turned off with `--no-<name>`, and listed like that in the help. */
    default?: string | boolean;
    /** Name of the value in the help. */
    value?: string;
    choices?: readonly string[];
    description: string;
}

/**
 * The options of the command line, in the order of the help. They are passed to `parseArgs` as they are.
 */
export const options = {
    path: {
        type: "string",
        short: "p",
        multiple: true,
        value: "path",
        description: "Source file path. Repeat the option for several paths",
    },
    type: {
        type: "string",
        short: "t",
        multiple: true,
        value: "name...",
        description: "Type name(s)",
    },
    id: {
        type: "string",
        short: "i",
        value: "name",
        description: "$id for generated schema",
    },
    tsconfig: {
        type: "string",
        short: "f",
        value: "path",
        description: "Custom tsconfig.json path",
    },
    compiler: {
        type: "string",
        value: "package",
        description: "Installed package whose TypeScript compiler runs instead, like tsrs",
    },
    expose: {
        type: "string",
        short: "e",
        value: "expose",
        default: "export",
        description: "Type exposing (all, none, export, or comma-separated type names)",
    },
    jsDoc: {
        type: "string",
        short: "j",
        value: "jsDoc",
        choices: ["none", "basic", "extended"],
        default: "extended",
        description: "Read JSDoc annotations",
    },
    "markdown-description": {
        type: "boolean",
        description: "Generate `markdownDescription` in addition to `description`",
    },
    "full-description": {
        type: "boolean",
        description: "Include the full raw JSDoc comment as `fullDescription` in the schema",
    },
    functions: {
        type: "string",
        value: "functions",
        choices: ["fail", "comment", "hide"],
        default: "comment",
        description:
            "How to handle functions. `fail` will throw an error. `comment` will add a comment. `hide` will treat the function like a NeverType or HiddenType.",
    },
    "discriminator-type": {
        type: "string",
        value: "type",
        choices: ["json-schema", "open-api"],
        default: "json-schema",
        description: "Discriminator style of discriminated unions",
    },
    minify: {
        type: "boolean",
        description: "Minify generated schema",
    },
    unstable: {
        type: "boolean",
        description: "Do not sort properties",
    },
    "strict-tuples": {
        type: "boolean",
        description: "Do not allow additional items on tuples",
    },
    "top-ref": {
        type: "boolean",
        default: true,
        description: "Do not create a top-level $ref definition",
    },
    "type-check": {
        type: "boolean",
        default: true,
        description: "Skip type checks (including tsconfig errors) to improve performance",
    },
    "ref-encode": {
        type: "boolean",
        default: true,
        description: "Do not encode references",
    },
    out: {
        type: "string",
        short: "o",
        value: "file",
        description: "Set the output file (default: stdout)",
    },
    "validation-keywords": {
        type: "string",
        multiple: true,
        value: "keyword",
        description: "Provide an additional validation keyword to include. Repeat the option for several keywords",
    },
    "additional-properties": {
        type: "boolean",
        description: "Allow additional properties for objects with no index signature",
    },
    version: {
        type: "boolean",
        short: "V",
        description: "Output the version number",
    },
    help: {
        type: "boolean",
        short: "h",
        description: "Display help",
    },
} as const satisfies Record<string, CliOption>;
