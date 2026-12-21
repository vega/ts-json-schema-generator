interface Service {
    start(port: number): boolean;
}

class Client {
    connect(): { host: string } {
        return { host: "localhost" };
    }

    static now(): Date {
        return new Date();
    }
}

// Every function type has the same id, so the instances of `ReturnType` inside `Wrap` differ only in the function.
type Wrap<T extends (...args: any) => any> = ReturnType<T>;

export interface MyObject {
    interfaceMethod: ReturnType<Service["start"]>;
    classMethod: ReturnType<Client["connect"]>;
    // `Uint8Array` has a number index signature, which must not be taken for the method.
    indexSignatureMethod: ReturnType<Uint8Array["join"]>;
    genericMethod: ReturnType<Array<number>["pop"]>;
    typeofMethodSignature: ReturnType<typeof Math.max>;
    typeofStaticMethod: ReturnType<typeof Client.now>;
    method: Service["start"];
    typeofMethod: typeof Math.max;
    wrappedInterfaceMethod: Wrap<Service["start"]>;
    wrappedClassMethod: Wrap<Client["connect"]>;
}
