# ts-json-schema-generator

[![CI](https://github.com/vega/ts-json-schema-generator/actions/workflows/test.yml/badge.svg)](https://github.com/vega/ts-json-schema-generator/actions/workflows/test.yml)
[![codecov](https://codecov.io/gh/vega/ts-json-schema-generator/branch/next/graph/badge.svg)](https://codecov.io/gh/vega/ts-json-schema-generator)
[![npm version](https://img.shields.io/npm/v/ts-json-schema-generator.svg)](https://www.npmjs.com/package/ts-json-schema-generator)
[![Try it out in our playground](https://img.shields.io/badge/Try%20it%20out%20in%20our%20playground-blue?logo=typescript&logoColor=white)](https://vega.github.io/ts-json-schema-generator/)

Extended version of [https://github.com/xiag-ag/typescript-to-json-schema](https://github.com/xiag-ag/typescript-to-json-schema).

Inspired by [`YousefED/typescript-json-schema`](https://github.com/YousefED/typescript-json-schema). Here's the differences list:

- this implementation avoids the use of `typeChecker.getTypeAtLocation()` (so probably it keeps correct type aliases)
- processing AST and formatting JSON schema have been split into two independent steps
- not exported types, interfaces, enums are not exposed in the `definitions` section in the JSON schema

## Contributors

This project is made possible by a [community of contributors](https://github.com/vega/ts-json-schema-generator/graphs/contributors). We welcome contributions of any kind (issues, code, documentation, examples, tests,...). Please read our [code of conduct](https://vega.github.io/vega/about/code-of-conduct) and the [contributing guide](CONTRIBUTING.md).

## Requirements

The generator uses the native TypeScript compiler (TypeScript 7.1 or newer) and needs Node.js 22.17 or newer. The compiler runs in a child process that is started the first time a program is created. For projects that cannot upgrade yet, version 2 of the generator works with TypeScript 5.9 and 6. In a [browser](#browser), the generator works with the WebAssembly build of the compiler.

See the [ts-json-schema-generator agent skill](skills/ts-json-schema-generator/SKILL.md).

## CLI Usage

Run the schema generator with npx:

```bash
npx ts-json-schema-generator --path 'my/project/**/*.ts' --type 'My.Type.Name'
```

Or install the package and then run it

```bash
npm install --save ts-json-schema-generator
./node_modules/.bin/ts-json-schema-generator --path 'my/project/**/*.ts' --type 'My.Type.Name'
```

Note that different platforms (e.g. Windows) may use different path separators and quotes so you may have to adjust the command above.

Also note that you need to quote paths with `*` as otherwise the shell will expand the paths and therefore only pass the first path to the generator.

`--path` can be repeated for several paths. A path that matches no file is an error.

The schema is the only output on stdout. Errors are written to stderr and set the exit code to 1.

In a terminal, the command mentions on stderr when a newer version is on npm, at most once a day. It looks that up in the background once a week. Set `NO_UPDATE_NOTIFIER=1` to turn that off. It is also off in CI and when stderr is not a terminal.

By default, the command-line generator will use the `tsconfig.json` file in the current working directory, or the first parent directory that contains a `tsconfig.json` file up to the root of the filesystem. If you want to use a different `tsconfig.json` file, you can use the `--tsconfig` option. In particular, if you need to use different compilation options for types, you may want to create a separate `tsconfig.json` file for the schema generation only.

If the files come from the `tsconfig.json` and not from `--path`, errors in the `tsconfig.json`, like unknown compiler options, are reported together with the type errors. `--no-type-check` skips both. With `--path`, only the compiler options of the `tsconfig.json` are used and its errors are ignored.

### Options

<!-- usage -->

```
Generate JSON schema from your Typescript sources

Usage: ts-json-schema-generator [options]

Options:
  -p, --path <path>                    Source file path. Repeat the option for several paths
  -t, --type <name...>                 Type name(s)
  -i, --id <name>                      $id for generated schema
  -f, --tsconfig <path>                Custom tsconfig.json path
  -e, --expose <expose>                Type exposing (all, none, export, or comma-separated type names)
  -j, --jsDoc <jsDoc>                  Read JSDoc annotations (choices: "none", "basic", "extended", default: "extended")
      --markdown-description           Generate `markdownDescription` in addition to `description`
      --full-description               Include the full raw JSDoc comment as `fullDescription` in the schema
      --functions <functions>          How to handle functions. `fail` will throw an error. `comment` will add a comment. `hide` will treat the function like a NeverType or HiddenType. (choices: "fail", "comment", "hide", default: "comment")
      --discriminator-type <type>      Discriminator style of discriminated unions (choices: "json-schema", "open-api", default: "json-schema")
      --minify                         Minify generated schema
      --unstable                       Do not sort properties
      --strict-tuples                  Do not allow additional items on tuples
      --no-top-ref                     Do not create a top-level $ref definition
      --no-type-check                  Skip type checks (including tsconfig errors) to improve performance
      --no-ref-encode                  Do not encode references
  -o, --out <file>                     Set the output file (default: stdout)
      --validation-keywords <keyword>  Provide an additional validation keyword to include. Repeat the option for several keywords
      --additional-properties          Allow additional properties for objects with no index signature
  -V, --version                        Output the version number
  -h, --help                           Display help

Examples:
  ts-json-schema-generator --path src/types.ts --type MyType
  ts-json-schema-generator -p 'src/**/*.ts' -p other/types.ts -t Foo Bar -o schema.json
  ts-json-schema-generator --tsconfig tsconfig.schema.json --type '*'
```

<!-- usagestop -->

## Programmatic Usage

```js
// main.js

const tsj = require("ts-json-schema-generator");
const fs = require("fs");

/** @type {import('ts-json-schema-generator').Config} */
const config = {
    path: "path/to/source/file",
    tsconfig: "path/to/tsconfig.json",
    type: "*", // Or <type-name> if you want to generate schema for that one type only
};

const outputPath = "path/to/output/file";

const generator = tsj.createGenerator(config);
try {
    const schema = generator.createSchema(config.type);
    const schemaString = JSON.stringify(schema, null, 2);
    fs.writeFileSync(outputPath, schemaString);
} finally {
    // Releases the program in the compiler process.
    generator.dispose();
}
```

Run the schema generator via `node main.js`.

The generator holds a program in the TypeScript compiler process until it is disposed. TypeScript code, and JavaScript on Node.js 24, can write [`using generator = createGenerator(config)`](https://github.com/tc39/proposal-explicit-resource-management) instead of calling `generator.dispose()`. `createGenerator` disposes only the program that it created. A program passed as `tsProgram`, or to `new SchemaGenerator`, stays with its owner unless `ownsProgram` (the fifth constructor argument) is `true`.

### Custom formatting

Extending the built-in formatting is possible by creating a custom formatter and adding it to the main formatter:

1. First we create a formatter, in this case for formatting function types (note that there is a built in one):

```ts
// my-function-formatter.ts
import { BaseType, Definition, FunctionType, SubTypeFormatter } from "ts-json-schema-generator";

export class MyFunctionTypeFormatter implements SubTypeFormatter {
    // You can skip this line if you don't need childTypeFormatter
    public constructor(private childTypeFormatter: TypeFormatter) {}

    public supportsType(type: BaseType): boolean {
        return type instanceof FunctionType;
    }

    public getDefinition(type: FunctionType): Definition {
        // Return a custom schema for the function property.
        return {
            type: "object",
            properties: {
                isFunction: {
                    type: "boolean",
                    const: true,
                },
            },
        };
    }

    // If this type does NOT HAVE children, generally all you need is:
    public getChildren(type: FunctionType): BaseType[] {
        return [];
    }

    // However, if children ARE supported, you'll need something similar to
    // this (see src/TypeFormatter/{Array,Definition,etc}.ts for some examples):
    public getChildren(type: FunctionType): BaseType[] {
        return this.childTypeFormatter.getChildren(type.getType());
    }
}
```

2. Then we add the formatter as a child to the core formatter using the augmentation callback:

```ts
import { createProgram, createParser, SchemaGenerator, createFormatter } from "ts-json-schema-generator";
import { MyFunctionTypeFormatter } from "./my-function-formatter.ts";
import fs from "fs";

const config = {
    path: "path/to/source/file",
    tsconfig: "path/to/tsconfig.json",
    type: "*", // Or <type-name> if you want to generate schema for that one type only
};

// We configure the formatter an add our custom formatter to it.
const formatter = createFormatter(config, (fmt, circularReferenceTypeFormatter) => {
    // If your formatter DOES NOT support children, e.g. getChildren() { return [] }:
    fmt.addTypeFormatter(new MyFunctionTypeFormatter());
    // If your formatter DOES support children, you'll need this reference too:
    fmt.addTypeFormatter(new MyFunctionTypeFormatter(circularReferenceTypeFormatter));
});

using program = createProgram(config);
const parser = createParser(program, config);
const generator = new SchemaGenerator(program, parser, formatter, config);
const schema = generator.createSchema(config.type);
const outputPath = "path/to/output/file";

const schemaString = JSON.stringify(schema, null, 2);
fs.writeFile(outputPath, schemaString, (err) => {
    if (err) throw err;
});
```

### Custom parsing

Similar to custom formatting, extending the built-in parsing works practically the same way:

1. First we create a parser, in this case for parsing construct types:

```ts
// my-constructor-parser.ts
import { Context, StringType, ReferenceType, BaseType, SubNodeParser } from "ts-json-schema-generator";
// use typescript exported by TJS to avoid version conflict
import { ts } from "ts-json-schema-generator";

export class MyConstructorParser implements SubNodeParser {
    supportsNode(node: ts.Node): boolean {
        return node.kind === ts.SyntaxKind.ConstructorType;
    }
    createType(node: ts.Node, context: Context, reference?: ReferenceType): BaseType | undefined {
        return new StringType(); // Treat constructors as strings in this example
    }
}
```

2. Then we add the parser as a child to the core parser using the augmentation callback:

```ts
import { createProgram, createParser, SchemaGenerator, createFormatter } from "ts-json-schema-generator";
import { MyConstructorParser } from "./my-constructor-parser.ts";
import fs from "fs";

const config = {
    path: "path/to/source/file",
    tsconfig: "path/to/tsconfig.json",
    type: "*", // Or <type-name> if you want to generate schema for that one type only
};

using program = createProgram(config);

// We configure the parser an add our custom parser to it.
const parser = createParser(program, config, (prs) => {
    prs.addNodeParser(new MyConstructorParser());
});

const formatter = createFormatter(config);
const generator = new SchemaGenerator(program, parser, formatter, config);
const schema = generator.createSchema(config.type);
const outputPath = "path/to/output/file";

const schemaString = JSON.stringify(schema, null, 2);
fs.writeFile(outputPath, schemaString, (err) => {
    if (err) throw err;
});
```

### TypeScript API

The generator is built on the API of the native TypeScript compiler, which is split into several modules. They are re-exported, so that custom parsers use the same version of TypeScript as the generator:

- `ts` is [`typescript/ast`](https://www.npmjs.com/package/typescript) with the syntax tree: `ts.Node`, `ts.SyntaxKind` and type guards like `ts.isInterfaceDeclaration`.
- `tsApi` is `typescript/sync` with the program and the type checker: `tsApi.API`, `tsApi.Program`, `tsApi.Checker`.
- `tsFs` is `typescript/fs` with in-memory file systems: `tsFs.createFileSystemWithLib`, `tsFs.createFileSystemLayer`.

`createProgram(config)` creates a `tsApi.Program`. To use your own program, for example one with an in-memory file system, create it with an `API` session and pass it as `tsProgram` in the config:

```ts
import { createGenerator, tsApi, tsFs } from "ts-json-schema-generator";

using api = new tsApi.API();
using snapshot = api.createSnapshot({
    fileSystem: tsFs.createFileSystemWithLib([["/schema.ts", "export interface MyType { name: string }"]]),
    createPrograms: [{ rootFiles: ["/schema.ts"], compilerOptions: {} }],
});
const [tsProgram] = snapshot.operation.createdPrograms;

using generator = createGenerator({ path: "/schema.ts", tsProgram, api });
const schema = generator.createSchema("MyType");
```

`api` is optional. With the session that created `tsProgram`, the generator sends some requests to the compiler together. It must be that session, which the API cannot check.

The program has to come from the same copy of `typescript` as the generator, otherwise the factory functions throw. If your project depends on `typescript` itself, install a version that matches the generator's range, so that it is installed only once, or create the program with `tsApi`.

Programs are not garbage collected. They live in the compiler process until they are disposed, or until their session is closed with `api.close()`. `closeDefaultApi()` closes the session that `createProgram(config)` and `createGenerator(config)` use by default.

Types that are not written down in the source code, like the inferred return type of a function, do not have a node. A type parser creates them from the types of the type checker:

```ts
import { Context, createParser, createProgram, createTypeParser } from "ts-json-schema-generator";

using program = createProgram(config);
const parser = createParser(program, config);
const typeParser = createTypeParser(program, config, parser);
const typeChecker = program.getProject().checker;

// `node` is a function declaration of one of the source files of the program.
const signature = typeChecker.getSignatureFromDeclaration(node);
const returnType = typeParser.createType(typeChecker.getReturnTypeOfSignature(signature), node, new Context(node));
```

### Browser

The native compiler does not run in a browser. TypeScript has an experimental WebAssembly build of the compiler in [`@typescript/typescript-wasip1-wasm`](https://www.npmjs.com/package/@typescript/typescript-wasip1-wasm), and `typescript/wasm` connects it to the same API. Create the program with it and pass it as `tsProgram`:

```ts
import { createGenerator, tsApi } from "ts-json-schema-generator";
import { instantiateWasm, WasmTransport } from "typescript/wasm";

// `wasmUrl` is the address of `lib/tsc.wasm` of `@typescript/typescript-wasip1-wasm`.
const wasm = await WebAssembly.compileStreaming(fetch(wasmUrl));
const transport = new WasmTransport({ instance: await instantiateWasm(wasm) });

// The compiler only reads the files that are set here. The default library is part of the WebAssembly build.
transport.setFile("/schema.ts", "export interface MyType { name: string }");

using api = new tsApi.API({ transport });
using tsProgram = api.createProgram(["/schema.ts"], {});

using generator = createGenerator({ tsProgram });
const schema = generator.createSchema("MyType");
```

- `@typescript/typescript-wasip1-wasm` has to be the same exact version as `typescript`.
- `path` and `tsconfig` read from the file system of Node.js, so they do not work in a browser.
- `tsc.wasm` of TypeScript 7.1 is 54 MB, or 14 MB with gzip.
- The API is synchronous. Run it in a web worker to keep the page responsive.
- TypeScript may change the WebAssembly build and `typescript/wasm` without notice.

## Macro for Vite, Rollup, Rolldown, webpack, Rspack and Node.js

`jsonSchema<T>()` is a macro. The call is replaced with the schema of `T` when the code is bundled or loaded, so there is no generation step.

```ts
import { jsonSchema } from "ts-json-schema-generator/macro";
import type { User } from "./types";

export const userSchema = jsonSchema<User>();
```

`userSchema` is a `TypedSchema<User>`, and `InferSchema<typeof userSchema>` is `User`.

Vite, Rollup and Rolldown use the plugin. It does not work with `@rollup/plugin-typescript`, which gives the other plugins JavaScript.

```ts
import { jsonSchemaPlugin } from "ts-json-schema-generator/plugin";

export default { plugins: [jsonSchemaPlugin()] };
```

webpack and Rspack use the loader:

```js
module.exports = {
    module: {
        rules: [{ test: /\.[cm]?tsx?$/, enforce: "pre", loader: "ts-json-schema-generator/loader" }],
    },
};
```

Node.js 22.18 or newer uses the hook, when Node.js itself removes the types. It does not work with `tsx`.

```sh
node --import ts-json-schema-generator/register app.ts
```

The plugin and the loader take the options of the generator, like `jsonSchemaPlugin({ tsconfig: "tsconfig.app.json" })`. By default, `tsconfig` is the nearest `tsconfig.json` of each file, or the project that it refers to and that has the file.

- Import `jsonSchema` by name and call it directly, in a `.ts`, `.tsx`, `.mts` or `.cts` file. `.vue` and `.svelte` files are not supported.
- `T` cannot be a type parameter: `function schemaOf<T>() { return jsonSchema<T>(); }` is an error.
- A call that was not replaced throws.

## Current state

- `interface` types
- `enum` types
- `union`, `tuple`, `type[]` types
- `Date`, `RegExp`, `URL` types
- `string`, `boolean`, `number` types
- `"value"`, `123`, `true`, `false`, `null`, `undefined` literals
- type aliases
- generics
- `typeof`
- `keyof`, including `keyof (A | B)`, which gives only the keys that all union members share
- mapped types, including utility types such as `Partial`, `Pick` and `Omit`. Homomorphic mapped types distribute over unions, so `Partial<A | B>` is `Partial<A> | Partial<B>`
- conditional types
- functions
- `Promise<T>` unwraps to `T`
- Overrides (like `@format`)
