#!/usr/bin/env node

const { join } = require("node:path");

// Without SHELL, oclif starts PowerShell to look up the parent shell each time it loads its config, which happens
// twice per run and costs about 600 ms. The shell is only used by plugins, and this CLI has none.
if (process.platform === "win32") {
    process.env.SHELL ??= process.env.COMSPEC ?? "cmd.exe";
}

const { execute } = require("@oclif/core");

execute({ loadOptions: { root: join(__dirname, ".."), userPlugins: false, devPlugins: false } });
