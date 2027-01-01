import { jsonSchema } from "ts-json-schema-generator/macro";

export function listSchemaOf<T>() {
    type List = T[];

    return jsonSchema<List>();
}
