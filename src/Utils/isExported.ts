import * as ts from "typescript/ast";
import { hasModifier } from "./modifiers.js";

/**
 * Ambient modules and declaration files without export declarations export all of their declarations implicitly.
 */
function isExportContext(container: ts.SourceFile | ts.ModuleDeclaration): boolean {
    if (container.flags & ts.NodeFlags.ExportContext) {
        return true;
    }

    const isAmbient = !!(container.flags & ts.NodeFlags.Ambient) || container.getSourceFile().isDeclarationFile;
    if (!isAmbient) {
        return false;
    }

    const statements: readonly ts.Statement[] = ts.isSourceFile(container)
        ? container.statements
        : container.body && ts.isModuleBlock(container.body)
          ? container.body.statements
          : [];

    return !statements.some((statement) => ts.isExportDeclaration(statement) || ts.isExportAssignment(statement));
}

/**
 * Declarations that are only exported through a separate export declaration (`export { Foo }`) do not count.
 */
export function isExported(node: ts.Node): boolean {
    const parent = node.parent as ts.Node | undefined;
    let container: ts.SourceFile | ts.ModuleDeclaration;

    if (!parent) {
        return false;
    } else if (ts.isSourceFile(parent)) {
        // Declarations in scripts are global and not exported.
        if (!ts.isExternalModule(parent)) {
            return false;
        }
        container = parent;
    } else if (ts.isModuleBlock(parent) && ts.isModuleDeclaration(parent.parent)) {
        container = parent.parent;
    } else {
        return false;
    }

    if (ts.canHaveModifiers(node) && hasModifier(node, ts.SyntaxKind.ExportKeyword)) {
        // A default export without a name, like `export default class {}`, cannot be referenced by a name.
        return !hasModifier(node, ts.SyntaxKind.DefaultKeyword) || !!(node as ts.Node & { name?: ts.Node }).name;
    }

    return isExportContext(container);
}
