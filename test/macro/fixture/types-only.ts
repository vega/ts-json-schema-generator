import type { TypedSchema } from "ts-json-schema-generator/macro";

// A schema that jsonSchema<string>() gives, in a file that does not call it.
export type StringSchema = TypedSchema<string>;
