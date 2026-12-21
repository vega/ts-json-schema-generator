export interface FunctionDeclaration {
    kind: "function";
    name: string;
}

export interface ClassDeclaration {
    kind: "class";
    name: string;
}

export interface CustomElementDeclaration {
    kind: "class";
    name: string;
    customElement: true;
}

/**
 * @discriminator kind
 */
export type Declaration = FunctionDeclaration | ClassDeclaration | CustomElementDeclaration;
