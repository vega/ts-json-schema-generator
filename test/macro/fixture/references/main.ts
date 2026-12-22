import { jsonSchema } from "ts-json-schema-generator/macro";
import type { Address } from "#address";

export const schema = jsonSchema<Address>();
