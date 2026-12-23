interface Thenable {
    then(): void;
}

export interface MyType {
    plain: { a: string } extends Thenable ? "yes" : "no";
    matched: { then(): void } extends Thenable ? "yes" : "no";
}
