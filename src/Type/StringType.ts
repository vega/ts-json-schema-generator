import { PrimitiveType } from "./PrimitiveType.js";

export class StringType extends PrimitiveType {
    /**
     * @param pattern What a template literal type like `` `_${string}` `` accepts. It decides conditional types and
     *   does not show in the schema.
     */
    constructor(
        protected preserveLiterals = false,
        protected pattern?: RegExp,
    ) {
        super();
    }

    public getId(): string {
        // `string & {}` keeps literal members, a plain `string` does not. They need different ids or a generic alias
        // caches the first one for both.
        if (this.pattern) {
            return `string-${this.pattern.source}`;
        }

        return this.preserveLiterals ? "string-with-literals" : "string";
    }

    public getPattern(): RegExp | undefined {
        return this.pattern;
    }

    public getPreserveLiterals(): boolean {
        return this.preserveLiterals;
    }
}
