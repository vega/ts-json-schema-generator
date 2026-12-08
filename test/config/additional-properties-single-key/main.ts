enum Key {
    A = "a",
    B = "b",
}

export interface MyObject {
    single: Partial<{ a: string }>;
    record: Record<"a", number>;
    omitted: Omit<{ a: string; b: string }, "b">;
    multiple: Partial<{ a: string; b: string }>;
    enumKeys: Record<Key, number>;
    noKeys: Record<never, number>;
}
