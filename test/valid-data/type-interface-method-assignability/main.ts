interface Thenable {
    then(): void;
}

interface Self {
    clone(): this;
}

interface Named {
    run(value: string): void;
    later?(value: string): void;
    /** @hidden */
    hidden(): void;
    /** @@hidden */
    alsoHidden(): void;
}

type AliasPromise = Promise<string>;

interface KeptPromise extends Promise<string> {}

class KeptPromiseClass extends Promise<string> {}

export interface MyType {
    plain: { a: string } extends Thenable ? "yes" : "no";
    matched: { then(): void } extends Thenable ? "yes" : "no";
    self: Self extends { clone(): unknown } ? "yes" : "no";
    promise: Promise<string> extends PromiseLike<string> ? "yes" : "no";
    aliasPromise: AliasPromise extends PromiseLike<string> ? "yes" : "no";
    keptPromise: KeptPromise extends PromiseLike<string> ? "yes" : "no";
    keptClass: KeptPromiseClass extends PromiseLike<string> ? "yes" : "no";
    date: Date extends { getTime(): number } ? "yes" : "no";
    named: Named["run"];
    iterator: IterableIterator<string>;
    iteratorNext: RegExpStringIterator<string> extends { next(): infer Result } ? Result : never;
    seesHidden: Named extends { hidden(): void } ? "yes" : "no";
    seesAlsoHidden: Named extends { alsoHidden(): void } ? "yes" : "no";
    isDate: Date extends Date ? "yes" : "no";
    genericDate: IsDate<Date>;
    unwrap: Unwrap<Promise<string>>;
    inferredDate: { d: Date } extends { d: infer D } ? D : never;
    functionProperty: { fn: string } extends { fn: () => number } ? "yes" : "no";
    methodAsString: { run: () => string } extends { run: string } ? "yes" : "no";
}

type IsDate<T> = T extends Date ? "yes" : "no";
type Unwrap<T> = T extends Promise<infer U> ? U : never;
