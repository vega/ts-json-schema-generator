# Migrating ts-json-schema-generator from 2.x to 3.0

Save the 2.x schemas and the commands that produced them. Use the same input files, root types and compiler options when comparing 3.0 output.

## Dependencies

The generator now starts the native TypeScript 7.1+ compiler in a child process. If you depend on the TypeScript 5.9 or 6 compiler API, keep the generator on 2.x.

Update the existing `ts-json-schema-generator` dependency to `^3.0.0` and refresh the lockfile. If you supply your own program, check for duplicate TypeScript installations with your package manager (for example, `npm ls typescript`).

## CLI and input files

- Each `--path` must match a file. Globs now use Node's `fs.globSync`. Quote each pattern and repeat the flag for separate inputs, for example `--path 'src/**/*.ts' --path shared/types.ts`. The API accepts a string or an array of strings for `path`.
- When the tsconfig supplies the files, invalid compiler options now fail the type check. Fix the reported options or select a dedicated config with `--tsconfig`. With explicit paths, the tsconfig supplies compiler options only. `--no-type-check` and `skipTypeCheck: true` skip both config diagnostics and type checking.
- Pass one value per `--validation-keywords` flag. For example, use `--validation-keywords unit --validation-keywords category`.

## Node.js API

Replace one-line calls like `createGenerator(config).createSchema("Order")` with one scoped generator for all the types of the same program. The compiler keeps programs alive until they are released, even if JavaScript garbage collects the generator.

```ts
import { createGenerator, type Config } from "ts-json-schema-generator";

function createSchemas(config: Config) {
    // Every generator creates its own program, so the types share one.
    using generator = createGenerator(config);

    return {
        order: generator.createSchema("Order"),
        customer: generator.createSchema("Customer"),
    };
}
```

`using` releases the generator at scope exit. Without `using`, call `generator.dispose()` in a `finally` block.

If you pass `tsProgram` or construct `new SchemaGenerator(...)` directly, you own the program by default. Dispose it after all its users finish. Call `closeDefaultApi()` only when finished with **all** programs in the shared session.

## Custom programs and parsers

Import the compiler modules from `ts-json-schema-generator`. The factories reject a program created by a different copy of TypeScript.

| 2.x                                   | 3.0                                                                                                                                           |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `ts.Node`, `ts.SyntaxKind` and guards | The `ts` export now comes from `typescript/ast`. Update custom parsers for the new node types.                                                |
| `ts.Program` and `ts.TypeChecker`     | Use `tsApi.Program` and `tsApi.Checker` from the re-export of `typescript/sync`.                                                              |
| `program.getTypeChecker()`            | Use `program.getProject().checker`.                                                                                                           |
| `ts.createProgram(...)`               | Use `createProgram({ ...DEFAULT_CONFIG, ...config })` from the generator for files on disk or a `tsApi.API` session for a custom file system. |

For an in-memory source, replace the old compiler host with a snapshot that owns the program.

```ts
import { createGenerator, tsApi, tsFs } from "ts-json-schema-generator";

using api = new tsApi.API();
using snapshot = api.createSnapshot({
    fileSystem: tsFs.createFileSystemWithLib([["/types.ts", "export interface Order { id: string }"]]),
    createPrograms: [{ rootFiles: ["/types.ts"], compilerOptions: {} }],
});
const [tsProgram] = snapshot.operation.createdPrograms;
using generator = createGenerator({ tsProgram });
const schema = generator.createSchema("Order");
```

## Review schema changes

Regenerate the schemas and test examples that should pass and fail. TypeScript 7 can reorder union members without changing validation. Check these differences separately.

- **Numeric keys.** In 2.x, `Record<number, string>` used `additionalProperties` for all keys. In 3.0 it uses `patternProperties` with `additionalProperties: false`. `{"1":"one"}` still passes, while `{"name":"one"}` now fails. Use a string index signature if arbitrary keys are intended.
- **Union keys.** `keyof (A | B)` now includes only shared keys. If `A` has `kind` and `x` and `B` has `kind` and `y`, only `"kind"` passes. Use `keyof A | keyof B` for all keys. Mapped types such as `Partial<A | B>` now distribute over the union.
- **Class fields.** ECMAScript `#private` fields and symbol keys are omitted. Check any consumers that relied on those properties.
