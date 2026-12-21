const MONACO = "https://cdn.jsdelivr.net/npm/monaco-editor@0.58.0/min";
const STORAGE_KEY = "ts-json-schema-generator-playground";

const DEFAULT_SOURCE = `/** A star in the night sky. */
export interface Star {
    /** @minLength 1 */
    name: string;
    constellation: string;
    spectrum: Spectrum;

    /** Distance in light years.
     * @minimum 0
     */
    distance: number;

    position: {
        rightAscension: number;
        declination: number;
    };

    aliases?: string[];
}

export type Spectrum =
    | "O" | "B" | "A"
    | "F" | "G" | "K" | "M";
`;

const DEFAULT_TSCONFIG = `{
    "compilerOptions": {
        "strict": true,
        "target": "es2022",
        "lib": ["es2022"],
        "skipLibCheck": true
    }
}
`;

/** The options of the generator, with the defaults of the library. `values` is a select, a boolean is a switch. */
const OPTIONS = [
    {
        key: "expose",
        values: ["export", "all", "none"],
        hint: "Which types become definitions: the exported ones, all of them, or none.",
    },
    {
        key: "jsDoc",
        values: ["extended", "basic", "none"],
        hint: "Which JSDoc annotations are read. extended also reads descriptions, examples and type overrides.",
    },
    {
        key: "functions",
        values: ["comment", "fail", "hide"],
        hint: "What a function type becomes: a $comment, an error, or nothing.",
    },
    {
        key: "discriminatorType",
        values: ["json-schema", "open-api"],
        hint: "How a discriminated union is written: with if/then, or with the discriminator of OpenAPI.",
    },
    { key: "topRef", value: true, hint: "Wrap the root type in a $ref to its definition." },
    { key: "sortProps", value: true, hint: "Sort the properties of the schema alphabetically." },
    { key: "encodeRefs", value: true, hint: "Encode the names in $ref as URI components." },
    { key: "strictTuples", value: false, hint: "Do not allow additional items on tuples." },
    { key: "additionalProperties", value: false, hint: "Allow additional properties on objects." },
    { key: "markdownDescription", value: false, hint: "Add a markdownDescription next to every description." },
    { key: "fullDescription", value: false, hint: "Add the whole JSDoc comment as fullDescription." },
    {
        key: "skipTypeCheck",
        value: false,
        hint: "Skip TypeScript diagnostics. The generator still needs to resolve every type used in the schema.",
    },
    { key: "minify", value: false, hint: "Write the schema without whitespace." },
    { key: "schemaId", text: "https://example.com/schema.json", hint: "The $id of the schema." },
    {
        key: "extraTags",
        text: "tag, anotherTag",
        hint: "More JSDoc tags to copy into the schema, separated by commas.",
    },
];

const defaultOf = (option) => option.values?.[0] ?? option.value ?? "";

const $ = (id) => document.getElementById(id);

const state = {
    source: DEFAULT_SOURCE,
    tsconfig: DEFAULT_TSCONFIG,
    type: "*",
    /** Only the options that differ from the defaults. */
    options: {},
};

const FILES = { "main.ts": "/main.ts", "tsconfig.json": "/tsconfig.json" };

let monaco;
let inputEditor;
let outputEditor;
const models = {};
const viewStates = {};
let activeFile = "main.ts";

/* State in the address, so that a link shares the whole playground. */

function toBase64Url(bytes) {
    let binary = "";

    for (const byte of bytes) {
        binary += String.fromCharCode(byte);
    }

    return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(text) {
    return Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
}

async function pipe(bytes, transform) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(transform)).arrayBuffer());
}

async function encodeState() {
    return toBase64Url(
        await pipe(new TextEncoder().encode(JSON.stringify(state)), new CompressionStream("deflate-raw")),
    );
}

async function decodeState(text) {
    return JSON.parse(
        new TextDecoder().decode(await pipe(fromBase64Url(text), new DecompressionStream("deflate-raw"))),
    );
}

async function restoreState() {
    try {
        const hash = location.hash.slice(1);
        const saved = hash ? await decodeState(hash) : JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");

        if (saved && typeof saved.source === "string") {
            Object.assign(state, {
                source: saved.source,
                tsconfig: typeof saved.tsconfig === "string" ? saved.tsconfig : DEFAULT_TSCONFIG,
                type: typeof saved.type === "string" ? saved.type : "*",
                options: Object.fromEntries(
                    OPTIONS.flatMap((option) => {
                        const value = saved.options?.[option.key];
                        return typeof value === typeof defaultOf(option) &&
                            (!option.values || option.values.includes(value))
                            ? [[option.key, value]]
                            : [];
                    }),
                ),
            });
        }
    } catch {
        // A broken link or storage starts from the example.
    }
}

let saveTimer;

function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
        const hash = await encodeState();
        history.replaceState(null, "", `#${hash}`);

        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch {
            // Storage can be full or turned off.
        }
    }, 400);
}

/* Generator */

let worker;
let ready = false;
let busy = false;
let queued = false;
let lastId = 0;
let runTimer;

function getConfig() {
    const types = state.type.split(/[\s,]+/).filter(Boolean);
    const config = { type: types.length > 1 ? types : (types[0] ?? "*") };

    for (const option of OPTIONS) {
        const value = state.options[option.key] ?? defaultOf(option);

        if (option.key === "extraTags") {
            config.extraTags = value.split(/[\s,]+/).filter(Boolean);
        } else if (value !== "") {
            config[option.key] = value;
        }
    }

    return config;
}

function run() {
    if (!ready || !monaco) {
        return;
    }

    if (busy) {
        queued = true;
        return;
    }

    busy = true;
    queued = false;
    setStatus("working", "Generating");
    worker.postMessage({
        kind: "generate",
        id: ++lastId,
        source: state.source,
        tsconfig: state.tsconfig,
        config: getConfig(),
    });
}

function schedule() {
    saveState();
    clearTimeout(runTimer);
    runTimer = setTimeout(run, 250);
}

function setStatus(kind, text) {
    $("status").dataset.state = kind;
    $("status-text").textContent = text;
}

function formatBytes(bytes) {
    return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} kB`;
}

function formatMegabytes(bytes) {
    return (bytes / 1024 / 1024).toFixed(1);
}

function showProblems(problems) {
    const list = $("problems");
    list.replaceChildren();

    const markers = { "main.ts": [], "tsconfig.json": [] };

    for (const problem of problems) {
        const file = Object.keys(FILES).find((name) => FILES[name] === problem.file);
        const located = file && problem.start;
        const item = document.createElement(located ? "button" : "div");
        item.className = "problem";

        const where = document.createElement("span");
        where.className = "problem-where";
        where.textContent = located
            ? `${file}:${problem.start.line + 1}:${problem.start.character + 1}`
            : (file ?? "error");

        const text = document.createElement("span");
        text.className = "problem-text";
        text.textContent = problem.message;

        const source = problem.code.startsWith("TSJ") ? "Generator" : "TypeScript";
        if (problem.code) {
            const code = document.createElement("span");
            code.className = "problem-code";
            code.textContent = ` · ${source} ${problem.code}`;
            where.append(code);
        }

        item.append(where, text);
        list.append(item);

        if (located) {
            const end = problem.end ?? problem.start;
            const marker = {
                severity: monaco.MarkerSeverity.Error,
                message: problem.message,
                code: problem.code,
                source,
                startLineNumber: problem.start.line + 1,
                startColumn: problem.start.character + 1,
                endLineNumber: end.line + 1,
                endColumn: end.character + 1,
            };

            markers[file].push(marker);
            item.addEventListener("click", () => {
                openFile(file);
                inputEditor.setPosition({ lineNumber: marker.startLineNumber, column: marker.startColumn });
                inputEditor.revealPositionInCenterIfOutsideViewport(inputEditor.getPosition());
                inputEditor.focus();
            });
        }
    }

    list.hidden = problems.length === 0;

    for (const [file, fileMarkers] of Object.entries(markers)) {
        monaco.editor.setModelMarkers(models[file], "generator", fileMarkers);
    }
}

function showResult(result) {
    const pane = $("output-pane");
    $("copy").disabled = !result.ok;

    if (result.ok) {
        const scroll = outputEditor.getScrollTop();
        models.schema.setValue(result.schema);
        outputEditor.setScrollTop(scroll);

        pane.classList.remove("stale");
        $("overlay").hidden = true;
        $("meta").textContent = [
            `${result.definitions} ${result.definitions === 1 ? "definition" : "definitions"}`,
            formatBytes(new Blob([result.schema]).size),
        ].join("  ·  ");
        showProblems([]);
        setStatus("ready", `Generated in ${Math.round(result.ms)} ms`);
    } else {
        pane.classList.add("stale");
        $("overlay").hidden = true;
        showProblems(result.problems);
        setStatus("error", result.problems.length === 1 ? "1 error" : `${result.problems.length} errors`);
    }
}

function onMessage({ data }) {
    if (data.kind === "progress") {
        const total = data.total ? ` of ${formatMegabytes(data.total)}` : "";

        $("progress").hidden = false;
        $("progress").style.setProperty("--value", data.total ? data.loaded / data.total : 0);
        $("overlay-detail").textContent = `${formatMegabytes(data.loaded)}${total} MB`;
        setStatus("loading", data.total ? `Loading ${Math.round((data.loaded / data.total) * 100)}%` : "Loading");
    } else if (data.kind === "ready") {
        ready = true;
        $("progress").hidden = true;
        run();
    } else if (data.kind === "failed") {
        $("progress").hidden = true;
        $("overlay").hidden = false;
        $("overlay").classList.add("failed");
        $("overlay-title").textContent = "The generator could not be started";
        $("overlay-detail").textContent = data.message;
        setStatus("error", "Not started");
    } else if (data.kind === "result") {
        busy = false;

        if (queued) {
            run();
        } else if (data.id === lastId) {
            showResult(data);
        }
    }
}

function loadCompiler() {
    worker?.terminate();
    ready = busy = queued = false;
    $("copy").disabled = true;
    $("overlay").hidden = false;
    $("overlay").classList.remove("failed");
    $("overlay-title").textContent = "Loading TypeScript";
    $("overlay-detail").textContent = "";
    $("progress").hidden = true;
    $("meta").textContent = "";
    if (inputEditor) {
        showProblems([]);
    }
    setStatus("loading", "Starting");
    worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    worker.onmessage = onMessage;
    worker.onerror = (event) => {
        onMessage({ data: { kind: "failed", message: event.message || "The worker could not be loaded." } });
    };
    worker.postMessage({ kind: "load", version: $("generator").value, typescript: $("typescript").value });
}

/* Options */

function countChangedOptions() {
    const count = Object.keys(state.options).length;

    $("options-count").hidden = count === 0;
    $("options-count").textContent = String(count);
}

function setOption(option, value, row) {
    if (value === defaultOf(option)) {
        delete state.options[option.key];
    } else {
        state.options[option.key] = value;
    }

    row.classList.toggle("changed", option.key in state.options);
    countChangedOptions();
    schedule();
}

function createOption(option) {
    const row = document.createElement("label");
    const value = state.options[option.key] ?? defaultOf(option);

    row.className = "option";
    row.title = option.hint;
    row.classList.toggle("changed", option.key in state.options);

    const name = document.createElement("span");
    name.className = "option-name";
    name.textContent = option.key;
    row.append(name);

    if (option.values) {
        const select = document.createElement("select");

        for (const choice of option.values) {
            select.append(new Option(choice, choice, false, choice === value));
        }

        select.addEventListener("change", () => setOption(option, select.value, row));
        row.append(select);
    } else if (option.text) {
        const input = document.createElement("input");

        input.type = "text";
        input.spellcheck = false;
        input.placeholder = option.text;
        input.value = value;
        input.addEventListener("input", () => setOption(option, input.value.trim(), row));
        row.classList.add("wide");
        row.append(input);
    } else {
        const input = document.createElement("input");

        input.type = "checkbox";
        input.className = "switch";
        input.checked = value;
        input.addEventListener("change", () => setOption(option, input.checked, row));
        row.classList.add("toggle");
        row.append(input);
    }

    return row;
}

function group(options) {
    const grid = document.createElement("div");
    grid.className = "options-grid";
    grid.append(...options.map(createOption));
    return grid;
}

function renderOptions() {
    const panel = $("options");

    const foot = document.createElement("div");
    foot.className = "options-foot";

    const note = document.createElement("span");
    note.textContent = "Generator options";

    const reset = document.createElement("button");
    reset.className = "button small";
    reset.textContent = "Reset";
    reset.addEventListener("click", () => {
        state.options = {};
        renderOptions();
        schedule();
    });

    foot.append(note, reset);
    panel.replaceChildren(
        group(OPTIONS.filter((option) => option.values)),
        group(OPTIONS.filter((option) => typeof option.value === "boolean")),
        group(OPTIONS.filter((option) => option.text)),
        foot,
    );
    countChangedOptions();
}

function toggleOptions(open) {
    $("options").hidden = !open;
    $("options-button").setAttribute("aria-expanded", String(open));
}

function setupHeader() {
    const type = $("type");

    type.value = state.type === "*" ? "" : state.type;
    type.addEventListener("input", () => {
        state.type = type.value.trim() || "*";
        schedule();
    });

    renderOptions();
    $("options-button").addEventListener("click", () => toggleOptions($("options").hidden));
    document.addEventListener("pointerdown", (event) => {
        if (!event.target.closest(".menu")) {
            toggleOptions(false);
        }
    });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !$("options").hidden) {
            toggleOptions(false);
            $("options-button").focus();
        }
    });

    async function copy(button, text) {
        const label = button.querySelector("span");
        const previous = label.textContent;
        button.disabled = true;
        try {
            await navigator.clipboard.writeText(text);
            label.textContent = "Copied";
        } catch {
            label.textContent = "Copy failed";
        }
        setTimeout(() => {
            label.textContent = previous;
            button.disabled = button.id === "copy" && $("output-pane").classList.contains("stale");
        }, 1400);
    }

    $("share").disabled = false;
    $("share").addEventListener("click", async () => {
        const url = new URL(location.href);
        url.hash = await encodeState();
        await copy($("share"), url.href);
    });
    $("copy").addEventListener("click", () => copy($("copy"), models.schema.getValue()));
}

/* Split */

function setupDivider() {
    const split = $("split");
    const divider = $("divider");
    const setRatio = (ratio) => split.style.setProperty("--ratio", `${Math.min(80, Math.max(20, ratio))}%`);
    const getRatio = () => Number.parseFloat(getComputedStyle(split).getPropertyValue("--ratio"));

    divider.addEventListener("pointerdown", (event) => {
        divider.setPointerCapture(event.pointerId);
        divider.classList.add("dragging");
        document.body.classList.add("resizing");
    });
    divider.addEventListener("pointermove", (event) => {
        if (divider.hasPointerCapture(event.pointerId)) {
            const box = split.getBoundingClientRect();
            setRatio(((event.clientX - box.left) / box.width) * 100);
        }
    });

    const stop = () => {
        divider.classList.remove("dragging");
        document.body.classList.remove("resizing");
    };

    divider.addEventListener("pointerup", stop);
    divider.addEventListener("pointercancel", stop);
    divider.addEventListener("dblclick", () => setRatio(50));
    divider.addEventListener("keydown", (event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            setRatio(getRatio() + (event.key === "ArrowLeft" ? -2 : 2));
        }
    });
}

/* Editors */

function loadMonaco() {
    return new Promise((resolve, reject) => {
        const script = document.createElement("script");

        script.src = `${MONACO}/vs/loader.js`;
        script.onerror = () => reject(new Error("The editor could not be loaded from the CDN."));
        script.onload = () => {
            window.require.config({ paths: { vs: `${MONACO}/vs` } });
            window.require(["vs/editor/editor.main"], (loaded) => resolve(window.monaco ?? loaded), reject);
        };
        document.head.append(script);
    });
}

function defineTheme() {
    monaco.editor.defineTheme("vega", {
        base: "vs-dark",
        inherit: true,
        rules: [
            { token: "comment", foreground: "899bc9" },
            { token: "keyword", foreground: "75c4ff" },
            { token: "type.identifier", foreground: "86ead9" },
            { token: "identifier", foreground: "e1e6ef" },
            { token: "string", foreground: "f5d593" },
            { token: "string.key.json", foreground: "94bcff" },
            { token: "number", foreground: "ffbc88" },
            { token: "keyword.json", foreground: "ffbc88" },
            { token: "delimiter", foreground: "adb7c9" },
        ],
        colors: {
            "editor.background": "#080d2c",
            "editor.foreground": "#dde3ed",
            "editorLineNumber.foreground": "#6071a8",
            "editorLineNumber.activeForeground": "#c0cae0",
            "editor.lineHighlightBackground": "#111c49",
            "editor.lineHighlightBorder": "#00000000",
            "editor.selectionBackground": "#32486e",
            "editorCursor.foreground": "#96baff",
            "editorIndentGuide.background1": "#1b2653",
            "editorError.foreground": "#ff938d",
            "editorOverviewRuler.border": "#00000000",
            "editorWidget.background": "#111942",
            "editorWidget.border": "#34447d",
            "menu.background": "#111942",
            "menu.foreground": "#eff1ff",
            "menu.selectionBackground": "#28467e",
            "menu.selectionForeground": "#ffffff",
            "menu.separatorBackground": "#354676",
            "scrollbarSlider.background": "#9ca6b52b",
            focusBorder: "#96baff",
        },
    });
}

function openFile(file) {
    if (file === activeFile) {
        return;
    }

    viewStates[activeFile] = inputEditor.saveViewState();
    activeFile = file;
    inputEditor.setModel(models[file]);
    inputEditor.restoreViewState(viewStates[file] ?? null);

    for (const tab of document.querySelectorAll(".tab[data-file]")) {
        tab.setAttribute("aria-pressed", String(tab.dataset.file === file));
    }
}

function createEditors() {
    const typescript = monaco.typescript ?? monaco.languages.typescript;
    const json = monaco.json ?? monaco.languages.json;

    // Errors come from the compiler of the generator, with the tsconfig of the playground. The language service of
    // the editor only completes and explains the code.
    typescript.typescriptDefaults.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: true });
    typescript.typescriptDefaults.setCompilerOptions({
        ...typescript.typescriptDefaults.getCompilerOptions(),
        strict: true,
        target: typescript.ScriptTarget.ESNext,
    });
    json.jsonDefaults.setDiagnosticsOptions({ validate: false });

    defineTheme();

    models["main.ts"] = monaco.editor.createModel(state.source, "typescript", monaco.Uri.parse("file:///main.ts"));
    models["tsconfig.json"] = monaco.editor.createModel(
        state.tsconfig,
        "json",
        monaco.Uri.parse("file:///tsconfig.json"),
    );
    models.schema = monaco.editor.createModel("", "json", monaco.Uri.parse("file:///schema.json"));
    models.schema.updateOptions({ tabSize: 2 });

    const options = {
        theme: "vega",
        // Keep the context menu in the same theme scope as the editor.
        useShadowDOM: false,
        automaticLayout: true,
        fontFamily: getComputedStyle(document.documentElement).getPropertyValue("--mono"),
        fontSize: 13.5,
        lineHeight: 22,
        wordWrap: "on",
        bracketPairColorization: { enabled: false },
        renderLineHighlightOnlyWhenFocus: true,
        minimap: { enabled: false },
        padding: { top: 14, bottom: 14 },
        scrollBeyondLastLine: false,
        smoothScrolling: true,
        renderLineHighlight: "line",
        overviewRulerLanes: 0,
        hideCursorInOverviewRuler: true,
        stickyScroll: { enabled: false },
        lineNumbersMinChars: 3,
        fixedOverflowWidgets: true,
        scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, useShadows: false },
    };

    inputEditor = monaco.editor.create($("input"), { ...options, model: models["main.ts"] });
    $("format").disabled = false;
    $("format").addEventListener("click", async () => {
        inputEditor.focus();
        await inputEditor.getAction("editor.action.formatDocument").run();
    });
    outputEditor = monaco.editor.create($("output"), {
        ...options,
        model: models.schema,
        readOnly: true,
        domReadOnly: true,
        links: false,
        renderLineHighlight: "none",
        matchBrackets: "never",
    });

    models["main.ts"].onDidChangeContent(() => {
        state.source = models["main.ts"].getValue();
        schedule();
    });
    models["tsconfig.json"].onDidChangeContent(() => {
        state.tsconfig = models["tsconfig.json"].getValue();
        schedule();
    });

    for (const tab of document.querySelectorAll(".tab[data-file]")) {
        tab.addEventListener("click", () => {
            openFile(tab.dataset.file);
            inputEditor.focus();
        });
    }
}

function setupVersions() {
    const form = $("versions");
    const packages = { generator: "ts-json-schema-generator", typescript: "@typescript/typescript-wasip1-wasm" };
    const exact = /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/;
    const url = new URL(location.href);
    for (const [id, name] of Object.entries(packages)) {
        const input = $(id);
        const versions = new Set([input.defaultValue]);
        const requested = url.searchParams.get(id);
        if (exact.test(requested)) {
            input.defaultValue = requested;
        }
        url.searchParams.set(id, input.defaultValue);
        function suggest() {
            const query = input.value === input.defaultValue ? "" : input.value;
            const matches = [...versions].filter((v) => v.includes(query)).slice(0, 10);
            $(`${id}-list`).replaceChildren(
                ...matches.map((v) => {
                    const button = document.createElement("button");
                    button.type = "button";
                    button.textContent = v;
                    button.onclick = () => {
                        input.value = v;
                        input.setCustomValidity("");
                    };
                    return button;
                }),
            );
        }
        input.onfocus = () => input.select();
        input.oninput = () => {
            input.setCustomValidity("");
            suggest();
        };
        let loaded = false;
        form.addEventListener("toggle", async (event) => {
            if (event.newState !== "open") {
                return;
            }
            suggest();
            if (loaded) {
                return;
            }
            loaded = true;
            try {
                const response = await fetch(`https://data.jsdelivr.com/v1/package/npm/${name}`);
                const listing = await response.json();
                for (const version of listing.versions) {
                    if (id === "generator") {
                        const pr = version.match(/--canary\.(\d+)/)?.[1];
                        if (
                            pr
                                ? Number(pr) < 2622
                                : Number.parseInt(version, 10) < 3 || /^3\.0\.0-(native|next\.[0-5]$)/.test(version)
                        ) {
                            continue;
                        }
                    }
                    versions.add(version);
                }
                suggest();
            } catch {
                // Exact versions still work if the registry is unavailable.
                loaded = false;
            }
        });
    }
    // Pin even the defaults so copying the address reproduces the same schema after an upgrade.
    history.replaceState(null, "", url);
    form.addEventListener("beforetoggle", (event) => {
        if (event.newState !== "open") {
            return;
        }
        form.reset();
        for (const id of Object.keys(packages)) {
            $(id).setCustomValidity("");
        }
    });
    form.onsubmit = (event) => {
        event.preventDefault();
        const submitted = new URL(location.href);
        for (const id of Object.keys(packages)) {
            if (!exact.test($(id).value)) {
                $(id).setCustomValidity("Enter an exact npm version, including the patch number.");
                $(id).reportValidity();
                return;
            }
            submitted.searchParams.set(id, $(id).value);
        }
        for (const id of Object.keys(packages)) {
            $(id).defaultValue = $(id).value;
        }
        history.replaceState(null, "", submitted);
        form.hidePopover();
        loadCompiler();
    };
}

async function start() {
    setupVersions();
    loadCompiler();
    setupDivider();

    await restoreState();
    setupHeader();

    try {
        monaco = await loadMonaco();
    } catch (error) {
        worker.onmessage({ data: { kind: "failed", message: error instanceof Error ? error.message : String(error) } });
        return;
    }

    createEditors();
    run();
}

void start();
