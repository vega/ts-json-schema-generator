import stringify from "safe-stable-stringify";
import { isSourceFile, type Node, type SourceFile } from "typescript/ast";
import type { Context } from "../NodeParser.js";
import { derefAliasedType } from "./derefType.js";
import { nodeProcess } from "./node.js";

export function hash(a: string | object): string | number {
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

/**
 * The key of a node and its ancestors is asked for again and again, and every ancestor would read the file name
 * from the compiler client, which decodes it on every access. Keys are cached per working directory, as the file
 * name is relative to it.
 */
let cacheCwd: string | undefined;
let nodeKeys = new WeakMap<Node, string>();
let fileHashes = new WeakMap<SourceFile, string | number>();

function getFileHash(source: SourceFile, cwd: string | undefined): string | number {
    let fileHash = fileHashes.get(source);
    if (fileHash === undefined) {
        // Without a working directory, like in a browser, the file name is used as it is.
        const filename = source.fileName.slice(cwd === undefined ? 0 : cwd.length + 1).replaceAll("/", "_");
        fileHash = hash(filename);
        fileHashes.set(source, fileHash);
    }
    return fileHash;
}

function getAncestorKey(node: Node, cwd: string | undefined): string {
    const cached = nodeKeys.get(node);
    if (cached !== undefined) {
        return cached;
    }

    const source = node.getSourceFile();
    const parentKey = node.parent ? `-${getAncestorKey(node.parent, cwd)}` : "";

    // When the node has no source file, we need to prevent collisions  with other sourceless nodes.
    // As they does not have any kind of reference to their parents, Math.random is the best we can
    // do to make them unique. The key is not cached, so that it stays different on every call.
    // getSourceFile() of a node created with the factory returns the root of its tree, not undefined.
    if (!isSourceFile(source)) {
        return `${Math.random()}${parentKey}`;
    }

    const key = `${getFileHash(source, cwd)}-${node.pos}-${node.end}${parentKey}`;
    if (!node.parent || nodeKeys.has(node.parent)) {
        nodeKeys.set(node, key);
    }
    return key;
}

/**
 * The key of a node without the arguments of a context.
 */
export function getNodeKey(node: Node): string {
    const cwd = nodeProcess?.cwd();
    if (cwd !== cacheCwd) {
        cacheCwd = cwd;
        nodeKeys = new WeakMap();
        fileHashes = new WeakMap();
    }

    return getAncestorKey(node, cwd);
}

export function getKey(node: Node, context: Context): string {
    const id = getNodeKey(node);
    const args = context.getArguments();

    // Conditional aliases can wrap the same resolved argument repeatedly during recursion.
    return args.length ? `${id}<${args.map((arg) => (arg ? derefAliasedType(arg).getId() : "")).join(",")}>` : id;
}
