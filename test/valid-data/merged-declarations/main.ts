export interface Merged {
    a: string;
}

export interface Merged {
    b: number;
}

export class Pet {
    name!: string;
}

export interface Pet {
    age?: number;
}

export enum Color {
    Red = "red",
}

export enum Color {
    Blue = "blue",
}

export interface Root {
    merged: Merged;
    pet: Pet;
    color: Color;
}
