import legacy = require("./legacy");

declare namespace Rev {
    export const mid: 35;
    export const revision: 1;
}

export type MyType = {
    space: typeof Rev;
    legacy: typeof legacy;
    imported: typeof import("./legacy");
};
