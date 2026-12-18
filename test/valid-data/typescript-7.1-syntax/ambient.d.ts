declare module "*" with { type: "text" } {
    const content: string;
    export default content;
}

declare module "*" with { type: "settings" } {
    export interface Settings {
        /** Port to listen on. */
        port: number;
        host?: string;
    }

    const content: Settings;
    export default content;
}
