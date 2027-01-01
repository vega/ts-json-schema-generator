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
    readonly: Readonly<Service>;
}
