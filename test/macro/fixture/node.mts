import { jsonSchema } from "ts-json-schema-generator/macro";
import type { Address } from "./address.ts";

process.stdout.write(JSON.stringify(jsonSchema<Address>()));
