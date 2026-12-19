import readme from "./README.md" with { type: "text" };
import settings from "./settings.cfg" with { type: "settings" };
import type { Settings } from "./settings.cfg" with { type: "settings" };
import source Plugin from "./plugin.wasm";

export interface MyObject {
    // Ambient modules with import attributes
    defaultImport: typeof readme;
    defaultImportOfInterface: typeof settings;
    typeImport: Settings;
    importType: import("./settings.cfg", { with: { type: "settings" } }).Settings;
    // Source phase imports
    sourceImport: typeof Plugin;
    // `--target es2026`
    es2026Method: ReturnType<Uint8Array["toBase64"]>;
}
