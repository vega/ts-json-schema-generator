declare class Client {
    connect(host: string): boolean;
    port(): number;
}

type Wrap<X extends (...args: any) => any> = ReturnType<X>;

export interface Wrapped {
    a: Wrap<Client["connect"]>;
    b: Wrap<Client["port"]>;
}

type L<T> = "a" | T;
type M<X> = L<X>;

export interface Literals {
    a: M<string & {}>;
    b: M<string>;
}
