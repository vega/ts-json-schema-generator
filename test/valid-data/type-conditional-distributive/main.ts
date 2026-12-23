type BooleanEduction = { id: "boolean" };
type CustomEduction = { id: "custom"; pattern: string };
type StandardizedEduction = BooleanEduction | CustomEduction;

type Expand<K> = K extends string ? { id: K } : never;
type ValidEduction<T> = T extends StandardizedEduction ? T : never;

export type MyObject = {
    expanded: Expand<"boolean" | "custom">;
    validId: ValidEduction<Expand<"boolean" | "custom">>["id"];
};
