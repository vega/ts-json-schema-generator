---
name: ts-json-schema-generator
description: Generate and debug JSON Schema from TypeScript with the ts-json-schema-generator CLI or Node.js API. Use when configuring the generator, investigating schema changes or migrating from 2.x to 3.0.
---

# ts-json-schema-generator

Check the project's generation script, installed version and tsconfig first. For a 2.x upgrade or a regression after upgrading, read the [3.0 migration guide](references/migration-3.md).

## Select the input and root type

Use the project's existing command when available. To isolate one exported type with the local CLI, adapt this example to the project and inspect stdout before writing a file.

```sh
npx ts-json-schema-generator --path 'src/types.ts' --tsconfig tsconfig.json --type Order
```

- Omit `--path` to take the input files from the tsconfig. Quote globs so the generator expands them.
- For the Node.js API, pass the file options to `createGenerator(config)` and the root name to `generator.createSchema("Order")`. In 3.0, dispose the generator after its last use.
- If the root is missing, check the exact name (including namespaces), direct export and `@internal` tags. For a generic like `Page<T>`, export a concrete alias such as `export type Orders = Page<Order>`.

## Check the result

Follow the top-level `$ref` into `definitions`. Requesting multiple roots or `--type '*'` can produce a collection of definitions with no root constraint. To validate a payload against a specific type, generate that type alone or reference its definition explicitly.

Check representative valid and invalid payloads with a draft-07 validator. If an object rejects extra keys, check its index signature and `additionalProperties` before enabling `--additional-properties` across the project. Make lasting changes in the source types, JSDoc or generator options and regenerate the schema.
