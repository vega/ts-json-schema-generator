declare function nest<T>(value: T): { value: T; next: ReturnType<typeof nest<T[]>> };

export class MyObject {
    nested = nest("a");
}
