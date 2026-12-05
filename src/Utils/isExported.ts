import * as ts from "typescript/ast";
import { hasModifier } from "./modifiers.js";

/**
 * Checks whether a module or namespace is an export context, in which all declarations are exported implicitly.
 * This is the case for ambient modules and declaration files that do not contain any export declarations.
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
 * Checks whether a declaration is exported from the module or namespace that contains it. A declaration is exported
 * if it has an `export` modifier or if it is declared in an ambient context that exports all of its declarations.
 *
 * Declarations that are only exported through a separate export declaration (`export { Foo }`) are not considered
 * to be exported by this function.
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
    } else if (ts.isModuleBlock(parent)) {
        container = parent.parent as ts.ModuleDeclaration;
    } else {
        return false;
    }

    if (ts.canHaveModifiers(node) && hasModifier(node, ts.SyntaxKind.ExportKeyword)) {
        // A default export without a name, like `export default class {}`, cannot be referenced by a name.
        return !hasModifier(node, ts.SyntaxKind.DefaultKeyword) || !!(node as ts.Node & { name?: ts.Node }).name;
    }

    return isExportContext(container);
}
