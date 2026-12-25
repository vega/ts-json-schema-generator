type Order = { items: { id: number }[] };

export type MyType = {
    item: Order["items"][0];
    text: string[][0];
    flag: (readonly boolean[])[0];
    named: string[]["0"];
    size: string[]["length"];
};
