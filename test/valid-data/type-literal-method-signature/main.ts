type Methods = {
    /** Returns the name. */
    getName(): string;
    setName(name: string, force?: boolean): void;
    reset?(): void;
    value: number;
};

export interface MyObject {
    methods: Methods;
    returned: ReturnType<Methods["getName"]>;
    parameters: Parameters<Methods["setName"]>;
}
