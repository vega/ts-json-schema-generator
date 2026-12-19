/**
 * The `process` of Node.js, or `undefined` where there is none, like in a browser. The generator works there with a
 * program of the WebAssembly build of the compiler, so the library never uses `process` or imports a built-in module
 * of Node.js directly.
 */
export function getNodeProcess(): NodeJS.Process | undefined {
    // Bundlers often define a `process` that only has `env`.
    // eslint-disable-next-line no-restricted-globals
    return typeof process !== "undefined" && typeof process.getBuiltinModule === "function" ? process : undefined;
}
