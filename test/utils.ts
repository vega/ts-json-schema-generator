import type { Options as AjvOptions } from "ajv";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import type { TestFn } from "node:test";
import stringify from "safe-stable-stringify";
import { t } from "try";
import type { Program } from "typescript/sync";
import type { FormatterAugmentor } from "../factory/formatter";
import { createFormatter } from "../factory/formatter";
import { createGenerator } from "../factory/generator.js";
import type { ParserAugmentor } from "../factory/parser";
import { createParser } from "../factory/parser";
import { createProgram, getDefaultApi } from "../factory/program";
import type { CompletedConfig, Config } from "../src/Config.js";
import { DEFAULT_CONFIG } from "../src/Config.js";
import { BaseError } from "../src/Error/BaseError.js";
import type { NodeParser } from "../src/NodeParser.js";
import { SchemaGenerator } from "../src/SchemaGenerator.js";
import type { TypeFormatter } from "../src/TypeFormatter.js";

const validator = new Ajv({ discriminator: true });
addFormats(validator);

const baseValidPath = "test/valid-data";
const baseConfigPath = "test/config";
const baseInvalidPath = "test/invalid-data";
// The test file of a fixture imports the generator, so every fixture program would type check the generator too.
const fixtureFiles = "!(*.test).ts";
// The default options of `createProgram` load `@types/node` and the DOM library into every program, which most
// fixtures do not use. Pass `tsconfig: undefined` to a fixture that needs them.
const fixtureTsconfig = "test/tsconfig.fixtures.json";

/**
 * Fails when the file is not in the form that `npm run test:update` writes, because the next update would rewrite it.
 */
async function readSchemaFile(schemaFile: string): Promise<string> {
    const text = (await fs.promises.readFile(schemaFile, "utf8")).replaceAll("\r\n", "\n");
    const schema: unknown = JSON.parse(text);
    assert.equal(text, stringify(schema, null, 2) + "\n", `Run \`npm run test:update\` to format ${schemaFile}`);
    return text;
}

/**
 * Creates a generator that disposes the program, and disposes the program right away if the generator cannot be
 * created.
 */
function createOwningGenerator(
    program: Program,
    createParts: (program: Program) => [NodeParser, TypeFormatter, Config?],
): SchemaGenerator {
    try {
        const [parser, formatter, config] = createParts(program);
        return new SchemaGenerator(program, parser, formatter, config, true);
    } catch (error) {
        program.dispose();
        throw error;
    }
}

export function assertConfigSchema(
    name: string,
    userConfig: Config & { type: string | string[] },
    tsconfig?: boolean,
    formatterAugmentor?: FormatterAugmentor,
    parserAugmentor?: ParserAugmentor,
): TestFn {
    return async () => {
        const config: CompletedConfig = {
            ...DEFAULT_CONFIG,
            tsconfig: fixtureTsconfig,
            ...userConfig,
            skipTypeCheck: !!process.env.FAST_TEST,
        };
        if (tsconfig) {
            config.tsconfig = path.resolve(baseConfigPath, name, "tsconfig.json");
        } else {
            config.path = path.resolve(baseConfigPath, name, fixtureFiles);
        }

        const [ok, error, generator] = t(() =>
            createOwningGenerator(createProgram(config, getDefaultApi()), (program) => [
                createParser(program, { ...config, api: getDefaultApi() }, parserAugmentor),
                createFormatter(config, formatterAugmentor),
                config,
            ]),
        );

        if (!ok) {
            if (error instanceof BaseError) {
                console.error(error.format(true));
            }

            throw error;
        }

        using disposable = generator;
        const schema = disposable.createSchema(config.type);
        const schemaFile = path.resolve(baseConfigPath, name, "schema.json");

        if (process.env.UPDATE_SCHEMA) {
            await fs.promises.writeFile(schemaFile, stringify(schema, null, 2) + "\n", "utf8");
        }

        const expected: unknown = JSON.parse(await readSchemaFile(schemaFile));
        // oxlint-disable-next-line unicorn/prefer-structured-clone -- Not a copy: like the schema file, the JSON form drops `undefined` values.
        const actual: unknown = JSON.parse(JSON.stringify(schema));

        assert.ok(typeof actual === "object" && actual !== null);
        assert.deepStrictEqual(actual, expected);

        const keywords: string[] = [];
        if (config.markdownDescription) {
            keywords.push("markdownDescription");
        }
        if (config.fullDescription) {
            keywords.push("fullDescription");
        }

        const localValidator = new Ajv({
            // skip full check if we are not encoding refs
            validateFormats: config.encodeRefs === false ? undefined : true,
            keywords: keywords.length ? keywords : undefined,
        });

        addFormats(localValidator);

        // Only `$async` schemas are validated asynchronously.
        void localValidator.validateSchema(actual);
        assert.equal(localValidator.errors, null);

        localValidator.compile(actual); // Will find MissingRef errors
    };
}

export function assertInvalidSchema(
    name: string,
    type: string | string[],
    message: string,
    config_?: Omit<Config, "type">,
) {
    return () => {
        const config: CompletedConfig = {
            ...DEFAULT_CONFIG,
            path: path.resolve(baseInvalidPath, name, fixtureFiles),
            tsconfig: fixtureTsconfig,
            type,
            expose: "export",
            topRef: true,
            jsDoc: "basic",
            skipTypeCheck: !!process.env.FAST_TEST,
            ...config_,
        };

        const [ok, error, generator] = t(() =>
            createOwningGenerator(createProgram(config, getDefaultApi()), (program) => [
                createParser(program, { ...config, api: getDefaultApi() }),
                createFormatter(config),
            ]),
        );

        if (!ok) {
            if (error instanceof BaseError) {
                console.error(error.format(true));
            }

            throw error;
        }

        using disposable = generator;
        assert.throws(() => disposable.createSchema(type), { message });
    };
}

export function assertValidSchema(
    relativePath: string,
    type?: Config["type"],
    config_?: Omit<Config, "type">,
    options?: {
        /**
         * Array of sample data
         * that should
         * successfully validate.
         */
        validSamples?: unknown[];
        /**
         * Array of sample data
         * that should
         * fail to validate.
         */
        invalidSamples?: unknown[];
        /**
         * Options to pass to Ajv
         * when creating the Ajv
         * instance.
         *
         * @default {strict:false}
         */
        ajvOptions?: AjvOptions;
        mainTsOnly?: boolean;
    },
): TestFn {
    return async () => {
        const config: CompletedConfig = {
            ...DEFAULT_CONFIG,
            path: path.resolve(baseValidPath, relativePath, options?.mainTsOnly ? "main.ts" : fixtureFiles),
            tsconfig: fixtureTsconfig,
            skipTypeCheck: !!process.env.FAST_TEST,
            type,
            ...config_,
        };

        const [ok, error, generator] = t(() => createGenerator(config));

        if (!ok) {
            if (error instanceof BaseError) {
                console.error(error.format(true));
            }

            throw error;
        }

        using disposable = generator;
        const schema = disposable.createSchema(config.type);
        const schemaFile = path.resolve(baseValidPath, relativePath, "schema.json");

        if (process.env.UPDATE_SCHEMA) {
            await fs.promises.writeFile(schemaFile, stringify(schema, null, 2) + "\n", "utf8");
        }

        const expected: unknown = JSON.parse(await readSchemaFile(schemaFile));
        // oxlint-disable-next-line unicorn/prefer-structured-clone -- Not a copy: like the schema file, the JSON form drops `undefined` values.
        const actual: unknown = JSON.parse(JSON.stringify(schema));

        assert.ok(typeof actual === "object" && actual !== null);
        assert.deepStrictEqual(actual, expected);

        let localValidator = validator;
        if (config.extraTags) {
            localValidator = new Ajv(options?.ajvOptions || { strict: false });
            addFormats(localValidator);
        }

        // Only `$async` schemas are validated asynchronously.
        void localValidator.validateSchema(actual);
        assert.equal(localValidator.errors, null);

        // Compile in all cases to detect MissingRef errors
        const validate = localValidator.compile(actual);

        // Use the compiled validator if there
        // are any samples.
        if (options?.invalidSamples) {
            for (const sample of options.invalidSamples) {
                const isValid = validate(sample);

                if (isValid) {
                    console.log("Unexpectedly Valid:", sample);
                }

                assert.equal(isValid, false);
            }
        }

        if (options?.validSamples) {
            for (const sample of options.validSamples) {
                const isValid = validate(sample);

                if (!isValid) {
                    console.log("Unexpectedly Invalid:", sample);
                    console.log("AJV Errors:", validate.errors);
                }

                assert.equal(isValid, true);
            }
        }
    };
}
