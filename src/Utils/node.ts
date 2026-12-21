/**
 * Everything that the library uses from Node.js. All of it is `undefined` where there is no Node.js, like in a browser,
 * where the generator works with a program of the WebAssembly build of the compiler.
 *
 * The built-in modules are not imported, as a bundle for a browser would fail to build.
 */

// Bundlers often define a `process` that only has `env`.
export const nodeProcess =
    // oxlint-disable-next-line no-restricted-globals
    typeof process !== "undefined" && typeof process.getBuiltinModule === "function" ? process : undefined;

export const nodeFs = nodeProcess?.getBuiltinModule("node:fs");
export const nodePath = nodeProcess?.getBuiltinModule("node:path");
