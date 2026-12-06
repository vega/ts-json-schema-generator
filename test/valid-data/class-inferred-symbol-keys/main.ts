declare const key: unique symbol;

function create() {
    return { name: "a", [key]: 1 };
}

export class MyObject {
    literal = { name: "a", [Symbol.iterator]: 1, [key]: 2 };
    created = create();
}
