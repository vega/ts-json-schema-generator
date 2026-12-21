interface Shape {
    kind: "circle" | "square" | "triangle";
    name: string;
}

interface Circle extends Shape {
    kind: "circle";
    radius: number;
}

interface Square extends Shape {
    kind: "square";
    side: number;
}

// Has the property of `Shape`, with every value
interface Named extends Shape {
    named: true;
}

/**
 * @discriminator kind
 */
export type MyType = Circle | Square | Named;
