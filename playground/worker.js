// The compiler API is synchronous, so the generator runs in this worker and the page stays responsive.

const PACKAGE = "ts-json-schema-generator";
const CDN = "https://cdn.jsdelivr.net/npm";
const SOURCE = "/main.ts";
const TSCONFIG = "/tsconfig.json";

/** @type {{ createGenerator: Function, tsApi: any, instantiateWasmSync: Function, WasmTransport: any, wasm: WebAssembly.Module } | undefined} */
let runtime;

self.onmessage = async ({ data }) => {
    if (data.kind === "load") {
        try {
            await load(data.version, data.typescript);
            self.postMessage({ kind: "ready" });
        } catch (error) {
            self.postMessage({ kind: "failed", message: error instanceof Error ? error.message : String(error) });
        }
    } else if (data.kind === "generate") {
        self.postMessage({ kind: "result", id: data.id, ...generate(data) });
    }
};

async function getJson(url) {
    const response = await fetch(url);

    if (!response.ok) {
        throw new Error(`${url} answered with ${response.status}.`);
    }

    return response.json();
}

async function loadGenerator(version, typescript) {
    const url = `${CDN}/${PACKAGE}@${version}/+esm`;
    const response = await fetch(url);

    if (!response.ok) {
        throw new Error(`${PACKAGE} ${version} could not be loaded from the CDN (${response.status}).`);
    }

    // Workers don't support import maps. Resolve jsDelivr's root-relative imports before loading the
    // module from a blob, keeping the compiler client on the same version as the WASM binary.
    const source = await response.text();
    if (!source.includes("/npm/typescript@") || !source.includes("/sync/+esm")) {
        throw new Error("Unexpected generator bundle");
    }
    const code = source
        .replaceAll('"/npm/', `"${CDN}/`)
        .replaceAll(/\/npm\/typescript@[^/"]+\//g, `/npm/typescript@${typescript}/`);
    const moduleUrl = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
    try {
        return await import(moduleUrl);
    } finally {
        URL.revokeObjectURL(moduleUrl);
    }
}

async function load(version, typescript) {
    const [generator, host, wasm] = await Promise.all([
        loadGenerator(version, typescript),
        import(`${CDN}/typescript@${typescript}/wasm/+esm`),
        loadWasm(typescript),
    ]);

    runtime = {
        createGenerator: generator.createGenerator,
        tsApi: generator.tsApi,
        instantiateWasmSync: host.instantiateWasmSync,
        WasmTransport: host.WasmTransport,
        wasm,
    };
}

async function loadWasm(version) {
    const name = `@typescript/typescript-wasip1-wasm@${version}`;
    const url = `https://unpkg.com/${name}/lib/tsc.wasm`;
    const cache = await self.caches?.open("tsjsg-compiler-v1").catch(() => undefined);
    const cached = await cache?.match(url).catch(() => undefined);
    if (cached) {
        try {
            return await WebAssembly.compileStreaming(cached);
        } catch {
            await cache.delete(url).catch(() => {});
        }
    }
    const [response, total] = await Promise.all([
        fetch(url),
        // The response is compressed, so its headers do not tell the size of the file.
        getJson(`https://data.jsdelivr.com/v1/packages/npm/${name}?structure=flat`)
            .then((listing) => listing.files.find((file) => file.name === "/lib/tsc.wasm")?.size)
            .catch(() => undefined),
    ]);

    if (!response.ok || !response.body) {
        throw new Error(`The TypeScript compiler ${version} could not be loaded (${response.status}).`);
    }

    let loaded = 0;
    let reported = 0;

    const progress = new TransformStream({
        transform(chunk, controller) {
            loaded += chunk.byteLength;

            if (performance.now() - reported > 80) {
                reported = performance.now();
                self.postMessage({ kind: "progress", loaded, total });
            }

            controller.enqueue(chunk);
        },
    });

    const copy = cache && response.clone();
    const module = await WebAssembly.compileStreaming(
        new Response(response.body.pipeThrough(progress), { headers: { "content-type": "application/wasm" } }),
    );
    // A quota error should not prevent a session from starting.
    if (cache) {
        await cache.put(url, copy).catch(() => {});
    }
    return module;
}

function sortKeys(value) {
    if (Array.isArray(value)) {
        return value.map(sortKeys);
    }

    if (value && typeof value === "object") {
        return Object.fromEntries(
            Object.keys(value)
                .sort()
                .map((key) => [key, sortKeys(value[key])]),
        );
    }

    return value;
}

function toProblem(diagnostic) {
    const source = diagnostic.source === undefined ? "TS" : diagnostic.source.replace(/[\s-]+$/, "");

    return {
        message: runtime.tsApi.flattenDiagnosticMessage(diagnostic, "\n"),
        code: diagnostic.code ? `${source}${diagnostic.code}` : source,
        file: diagnostic.fileName,
        start: diagnostic.startPosition,
        end: diagnostic.endPosition,
    };
}

function errorToProblems(error) {
    // Errors of the generator carry a diagnostic, like the ones of the compiler.
    if (error?.diagnostic) {
        const cause = error.cause instanceof Error ? `\n${error.cause.message}` : "";
        const problem = toProblem(error.diagnostic);

        return [
            { ...problem, message: problem.message + cause },
            ...(error.diagnostic.relatedInformation ?? []).map(toProblem),
        ];
    }

    return [{ message: error instanceof Error ? error.message : String(error), code: "" }];
}

function generate({ source, tsconfig, config }) {
    const { createGenerator, tsApi, instantiateWasmSync, WasmTransport, wasm } = runtime;
    const started = performance.now();
    const fail = (problems) => ({ ok: false, problems, ms: performance.now() - started });

    let api;

    try {
        // A new instance for every run, so that nothing of the last program stays in the memory of the compiler.
        const transport = new WasmTransport({ instance: instantiateWasmSync(wasm, { stdout() {}, stderr() {} }) });
        transport.setFile(SOURCE, source);
        transport.setFile(TSCONFIG, tsconfig);
        api = new tsApi.API({ transport });

        const { config: json, error } = api.parseConfigFileTextToJson(TSCONFIG, tsconfig);

        if (error) {
            return fail([toProblem(error)]);
        }

        const parsed = api.parseJsonConfigFileContent({ ...json, files: [SOURCE] }, { configDirectory: "/" });
        const program = api.createProgram(
            [SOURCE],
            { ...parsed.options, noEmit: true },
            { configFileParsingDiagnostics: parsed.errors },
        );

        if (!config.skipTypeCheck) {
            const diagnostics = tsApi.sortAndDeduplicateDiagnostics(
                api
                    .batch(
                        program.getConfigFileParsingDiagnostics.gen(),
                        program.getProgramDiagnostics.gen(),
                        program.getSyntacticDiagnostics.gen(),
                        program.getGlobalDiagnostics.gen(),
                        program.getSemanticDiagnostics.gen(),
                    )
                    .flat(),
            );

            if (diagnostics.length) {
                return fail(diagnostics.map(toProblem));
            }
        }

        const schema = createGenerator({ ...config, tsProgram: program }).createSchema(config.type);
        const sorted = config.sortProps === false ? schema : sortKeys(schema);

        return {
            ok: true,
            schema: config.minify ? JSON.stringify(sorted) : JSON.stringify(sorted, null, 2),
            definitions: Object.keys(schema.definitions ?? {}).length,
            ms: performance.now() - started,
        };
    } catch (error) {
        return fail(errorToProblems(error));
    } finally {
        try {
            api?.close();
        } catch {
            // The compiler is already gone.
        }
    }
}
