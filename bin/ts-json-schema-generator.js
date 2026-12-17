#!/usr/bin/env node

// A rejection is left unhandled on purpose: Node prints the error and exits with code 1.
// oxlint-disable-next-line typescript/no-require-imports
void require("../dist/src/Cli/main.js").main(process.argv.slice(2));
