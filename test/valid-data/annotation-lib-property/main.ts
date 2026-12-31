export interface MyObject {
    direct: Pick<ArrayBufferView, "byteLength">;
    partial: Partial<Omit<ArrayBufferView, "buffer" | "byteOffset">>;
}
