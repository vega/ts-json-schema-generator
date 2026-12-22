import { PrimitiveType } from "./PrimitiveType.js";

export class StringType extends PrimitiveType {
    constructor(protected preserveLiterals = false) {
        super();
    }

    public getId(): string {
        // `string & {}` keeps literal members, a plain `string` does not. They need different ids or a generic alias
        // caches the first one for both.
        return this.preserveLiterals ? "string-with-literals" : "string";
    }

    public getPreserveLiterals(): boolean {
        return this.preserveLiterals;
    }
}
