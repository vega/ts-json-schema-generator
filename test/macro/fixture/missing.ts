import { jsonSchema } from "ts-json-schema-generator/macro";
import type { Missing } from "./a-module-that-does-not-exist";

export const schema = jsonSchema<{ missing: Missing }>();
