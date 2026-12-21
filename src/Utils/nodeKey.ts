import stringify from "safe-stable-stringify";
import type { Node } from "typescript/ast";
import type { Context } from "../NodeParser.js";
import { derefAliasedType } from "./derefType.js";
import { nodeProcess } from "./node.js";

export function hash(a: string | boolean | number | object): string | number {
    if (typeof a === "number") {
        return a;
    }

    const str = typeof a === "string" ? a : stringify(a);

    // short strings can be used as hash directly, longer strings are hashed to reduce memory usage
    if (str.length < 20) {
        return str;
    }

    // from http://werxltd.com/wp/2010/05/13/javascript-implementation-of-javas-string-hashcode-method/
    let h = 0;
    for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        h = (h << 5) - h + char;
        h = h & h; // Convert to 32bit integer
    }

    // we only want positive integers
    if (h < 0) {
        return -h;
    }

    return h;
}

export function getKey(node: Node, context: Context): string {
    const ids: (number | string)[] = [];

    while (node) {
        const source = node.getSourceFile();

        // When the node has no source file, we need to prevent collisions  with other sourceless nodes.
        // As they does not have any kind of reference to their parents, Math.random is the best we can
        // do to make them unique
        if (!source) {
            ids.push(Math.random());
        } else {
            // Without a working directory, like in a browser, the file name is used as it is.
            const cwd = nodeProcess?.cwd();
            const filename = source.fileName.slice(cwd === undefined ? 0 : cwd.length + 1).replaceAll("/", "_");
            ids.push(hash(filename), node.pos, node.end);
        }

        node = node.parent;
    }

    const id = ids.join("-");
    const args = context.getArguments();

    // Conditional aliases can wrap the same resolved argument repeatedly during recursion.
    return args.length ? `${id}<${args.map((arg) => (arg ? derefAliasedType(arg).getId() : "")).join(",")}>` : id;
}
