// Runs the command from its TypeScript source, so it has to be started with tsx: `npm run run -- <args>`.

const { join } = require("node:path");
const { execute } = require("@oclif/core");
const pjson = require("../package.json");

pjson.oclif.commands.target = "./ts-json-schema-generator.ts";
// No update checks while developing or testing.
pjson.oclif.plugins = [];

execute({ loadOptions: { root: join(__dirname, ".."), pjson, userPlugins: false, devPlugins: false } });
