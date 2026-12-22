// Characters that take more than one byte come before the calls: é, 日本語, 😀
import { jsonSchema as schemaOf } from "ts-json-schema-generator/macro";
import type { User } from "./types";

export const sameLine = [schemaOf<User>(), schemaOf<string[]>()];

export const severalLines = schemaOf<{
    id: string;
}>();

// The parameter has the name of the import, so its call is not a call of the macro.
export const shadowed = ((schemaOf: <T>() => string) => schemaOf<User>())(() => "not the macro");
