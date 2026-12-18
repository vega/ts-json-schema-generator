import codspeedPlugin from "@codspeed/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
    plugins: [codspeedPlugin()],
    test: {
        benchmark: {
            include: ["bench/**/*.bench.mts"],
        },
        // Vite's module runner adds a getter to every access of an imported binding. Node loads the benchmarks and the
        // built package directly instead.
        experimental: {
            viteModuleRunner: false,
        },
        // A schema of vega-lite takes about a second, and every benchmark generates it several times.
        testTimeout: 10 * 60 * 1000,
        hookTimeout: 60 * 1000,
    },
});
