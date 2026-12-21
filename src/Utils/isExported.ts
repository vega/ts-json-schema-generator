import {
    canHaveModifiers,
    isExternalModule,
    isModuleBlock,
    isModuleDeclaration,
    isSourceFile,
    NodeFlags,
    SyntaxKind,
    type ModuleDeclaration,
    type Node,
    type SourceFile,
} from "typescript/ast";
import { hasModifier } from "./modifiers.js";

/**
 * Ambient modules and declaration files without export declarations export all of their declarations implicitly. The
 * binder marks them with `NodeFlags.ExportContext`.
 */
function isExportContext(container: SourceFile | ModuleDeclaration): boolean {
    return !!(container.flags & NodeFlags.ExportContext);
}

/**
 * Declarations that are only exported through a separate export declaration (`export { Foo }`) do not count.
 */
export function isExported(node: Node): boolean {
    const parent = node.parent as Node | undefined;
    let container: SourceFile | ModuleDeclaration;

    if (!parent) {
        return false;
    } else if (isSourceFile(parent)) {
        // Declarations in scripts are global and not exported.
        if (!isExternalModule(parent)) {
            return false;
        }
        container = parent;
    } else if (isModuleBlock(parent) && isModuleDeclaration(parent.parent)) {
        container = parent.parent;
    } else {
        return false;
    }

    if (canHaveModifiers(node) && hasModifier(node, SyntaxKind.ExportKeyword)) {
        // A default export without a name, like `export default class {}`, cannot be referenced by a name.
        return !hasModifier(node, SyntaxKind.DefaultKeyword) || !!(node as Node & { name?: Node }).name;
    }

    return isExportContext(container);
}
