import {
    canHaveModifiers,
    isExportAssignment,
    isExportDeclaration,
    isExternalModule,
    isIdentifier,
    isModuleBlock,
    isModuleDeclaration,
    isNamedExports,
    isSourceFile,
    NodeFlags,
    SyntaxKind,
    type ModuleBlock,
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

const localExportNames = new WeakMap<SourceFile | ModuleBlock, Set<string>>();

/**
 * Local names that a separate `export { Foo }` or `export default Foo` publishes from this statement list.
 * Re-exports from another module do not name a declaration in this list.
 */
function exportedLocalNames(container: SourceFile | ModuleBlock): Set<string> {
    const cached = localExportNames.get(container);
    if (cached) {
        return cached;
    }

    const names = new Set<string>();
    for (const statement of container.statements) {
        if (
            isExportDeclaration(statement) &&
            !statement.moduleSpecifier &&
            statement.exportClause &&
            isNamedExports(statement.exportClause)
        ) {
            for (const element of statement.exportClause.elements) {
                const localName = element.propertyName ?? element.name;
                if (isIdentifier(localName)) {
                    names.add(localName.text);
                }
            }
        } else if (isExportAssignment(statement) && !statement.isExportEquals && isIdentifier(statement.expression)) {
            names.add(statement.expression.text);
        }
    }

    localExportNames.set(container, names);
    return names;
}

function declarationName(node: Node): string | undefined {
    const name = (node as Node & { name?: Node }).name;
    return name && isIdentifier(name) ? name.text : undefined;
}

/**
 * A declaration is exported when it has the export keyword, when its file exports every declaration, or when a local
 * export clause or default export names it.
 */
export function isExported(node: Node): boolean {
    const parent = node.parent as Node | undefined;
    let container: SourceFile | ModuleDeclaration;
    let statements: SourceFile | ModuleBlock;

    if (!parent) {
        return false;
    } else if (isSourceFile(parent)) {
        // Declarations in scripts are global and not exported.
        if (!isExternalModule(parent)) {
            return false;
        }
        container = parent;
        statements = parent;
    } else if (isModuleBlock(parent) && isModuleDeclaration(parent.parent)) {
        container = parent.parent;
        statements = parent;
    } else {
        return false;
    }

    if (canHaveModifiers(node) && hasModifier(node, SyntaxKind.ExportKeyword)) {
        // A default export without a name, like `export default class {}`, cannot be referenced by a name.
        return !hasModifier(node, SyntaxKind.DefaultKeyword) || !!(node as Node & { name?: Node }).name;
    }

    if (isExportContext(container)) {
        return true;
    }

    const name = declarationName(node);
    return !!name && exportedLocalNames(statements).has(name);
}
