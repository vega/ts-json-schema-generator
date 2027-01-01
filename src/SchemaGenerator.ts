import {
    isArrowFunction,
    isClassDeclaration,
    isConstructorTypeNode,
    isEnumDeclaration,
    isExportDeclaration,
    isExportSpecifier,
    isFunctionDeclaration,
    isFunctionExpression,
    isIdentifier,
    isImportSpecifier,
    isInterfaceDeclaration,
    isTypeAliasDeclaration,
    isVariableDeclaration,
    InternalSymbolName,
    SyntaxKind,
    type ClassDeclaration,
    type Declaration,
    type EnumDeclaration,
    type InterfaceDeclaration,
    type Node,
    type SourceFile,
    type TypeAliasDeclaration,
} from "typescript/ast";
import { SymbolFlags, type Checker, type Program, type Symbol as TsSymbol } from "typescript/sync";
import type { Config } from "./Config.js";
import { MultipleDefinitionsError, RootlessError, UnhandledError } from "./Error/Errors.js";
import { Context, type NodeParser } from "./NodeParser.js";
import type { Definition } from "./Schema/Definition.js";
import type { Schema } from "./Schema/Schema.js";
import type { BaseType } from "./Type/BaseType.js";
import { DefinitionType } from "./Type/DefinitionType.js";
import type { TypeFormatter } from "./TypeFormatter.js";
import type { StringMap } from "./Utils/StringMap.js";
import { hasJsDocTag } from "./Utils/hasJsDocTag.js";
import { removeUnreachable } from "./Utils/removeUnreachable.js";
import { castArray } from "./Utils/castArray.js";
import { isExported } from "./Utils/isExported.js";
import { symbolAtNode } from "./Utils/symbolAtNode.js";
import { getDeclarations } from "./Utils/symbolDeclarations.js";
import { getFullyQualifiedName } from "./Utils/checkerCache.js";
import { getLocalFullName } from "./Utils/getLocalFullName.js";

// The fully qualified name of a named declaration ends with its name, for example `Namespace.Name`.
function isOtherName(name: string, fullName: string): boolean {
    return fullName !== name && !fullName.endsWith(`.${name}`);
}

export class SchemaGenerator implements Disposable {
    /**
     * @param ownsProgram Whether disposing the generator also disposes the program. `createGenerator` sets this for
     *   the programs that it creates.
     */
    public constructor(
        protected readonly program: Program,
        protected readonly nodeParser: NodeParser,
        protected readonly typeFormatter: TypeFormatter,
        protected readonly config?: Config,
        protected readonly ownsProgram = false,
    ) {}

    public dispose(): void {
        if (!this.ownsProgram) {
            return;
        }

        try {
            this.program.dispose();
        } catch {
            // The compiler process is already gone, which releases the program as well.
        }
    }

    public [Symbol.dispose](): void {
        this.dispose();
    }

    public createSchema(fullNames?: string | string[]): Schema {
        const rootNodes = this.getRootNodes(castArray(fullNames));
        return this.createSchemaFromNodes(rootNodes);
    }

    public createSchemaFromNodes(rootNodes: Node[]): Schema {
        const roots = rootNodes.map((rootNode) => ({
            rootNode,
            rootType: this.nodeParser.createType(rootNode, new Context()),
        }));

        const rootTypeDefinitions = roots.map((root) => this.getRootTypeDefinition(root.rootType, root.rootNode));
        const rootTypeDefinition = rootTypeDefinitions.length === 1 ? rootTypeDefinitions[0] : undefined;
        const definitions: StringMap<Definition> = {};

        for (const root of roots) {
            try {
                this.appendRootChildDefinitions(root.rootType, definitions);
            } catch (error) {
                throw UnhandledError.from(
                    "Unhandled error while appending Child Type Definition.",
                    root.rootNode,
                    error,
                );
            }
        }

        const reachableDefinitions = rootTypeDefinitions.reduce<StringMap<Definition>>(
            (acc, def) => Object.assign(acc, removeUnreachable(def, definitions)),
            {},
        );

        return {
            ...(this.config?.schemaId ? { $id: this.config.schemaId } : null),
            $schema: "http://json-schema.org/draft-07/schema#",
            // The root document stays an object, because it also carries `$schema` and `definitions`.
            ...(rootTypeDefinition === undefined || rootTypeDefinition === true
                ? null
                : typeof rootTypeDefinition === "object"
                  ? rootTypeDefinition
                  : { not: {} }),
            definitions: reachableDefinitions,
        };
    }

    protected getRootNodes(fullNames: string[] | undefined): Node[] {
        // ["*"] means generate everything.
        if (fullNames && fullNames.includes("*") && fullNames.length > 1) {
            throw new Error("Cannot mix '*' with specific type names");
        }

        const generateAll = !fullNames || fullNames.length === 0 || (fullNames.length === 1 && fullNames[0] === "*");
        if (!generateAll) {
            return fullNames.map((name) => this.findNamedNode(name));
        }

        const rootSourceFiles = this.getSourceFiles(this.program.getRootFileNames());
        const rootNodes = new Map<string, Node>();
        this.appendTypes(rootSourceFiles, this.getTypeChecker(), rootNodes);
        return [...rootNodes.values()];
    }

    protected findNamedNode(fullName: string): Node {
        const typeChecker = this.getTypeChecker();
        const allTypes = new Map<string, Node>();
        const { projectFiles, externalFiles } = this.partitionFiles();

        // Loading a source file is a request to the compiler, so the files that most likely declare the type come
        // first.
        for (const fileNames of [this.program.getRootFileNames(), projectFiles, externalFiles]) {
            this.appendTypes(this.getSourceFiles(fileNames), typeChecker, allTypes, fullName);

            const node = allTypes.get(fullName);
            if (node) {
                return node;
            }
        }

        throw new RootlessError(fullName);
    }

    protected getRootTypeDefinition(rootType: BaseType, rootNode: Node): Definition {
        try {
            return this.typeFormatter.getDefinition(rootType);
        } catch (error) {
            throw UnhandledError.from("Unhandled error while creating Root Type Definition.", rootNode, error);
        }
    }

    protected appendRootChildDefinitions(rootType: BaseType, childDefinitions: StringMap<Definition>): void {
        const seen = new Set<string>();

        const children = this.typeFormatter
            .getChildren(rootType)
            .filter((child): child is DefinitionType => child instanceof DefinitionType)
            .filter((child) => {
                if (!seen.has(child.getId())) {
                    seen.add(child.getId());
                    return true;
                }
                return false;
            });

        const ids = new Map<string, string>();
        for (const child of children) {
            const name = child.getName();
            const previousId = ids.get(name);
            // Strip def- prefixes from IDs. DefinitionType.getId() returns "def-{innerType.getId()}"
            // and for generic types, nested DefinitionTypes also add def- prefixes. Stripping all
            // of them normalizes the comparison for types that may be wrapped differently.
            const childId = child.getId().replaceAll("def-", "");

            if (previousId && childId !== previousId) {
                throw new MultipleDefinitionsError(
                    name,
                    child,
                    children.find((c) => c.getId().replaceAll("def-", "") === previousId),
                );
            }
            ids.set(name, childId);
        }

        children.reduce((definitions, child) => {
            const name = child.getName();
            if (!(name in definitions)) {
                definitions[name] = this.typeFormatter.getDefinition(child.getType());
            }
            return definitions;
        }, childDefinitions);
    }
    protected getTypeChecker(): Checker {
        return this.program.getProject().checker;
    }

    protected getSourceFiles(fileNames: readonly string[]): SourceFile[] {
        return fileNames.flatMap((fileName) => {
            const sourceFile = this.program.getSourceFile(fileName);
            return sourceFile === undefined ? [] : [sourceFile];
        });
    }

    protected partitionFiles(): {
        projectFiles: string[];
        externalFiles: string[];
    } {
        const projectFiles = new Array<string>();
        const externalFiles = new Array<string>();

        for (const fileName of this.program.getSourceFileNames()) {
            const destination = fileName.includes("/node_modules/") ? externalFiles : projectFiles;
            destination.push(fileName);
        }

        return { projectFiles, externalFiles };
    }

    protected appendTypes(
        sourceFiles: readonly SourceFile[],
        typeChecker: Checker,
        types: Map<string, Node>,
        fullName?: string,
    ): void {
        for (const sourceFile of sourceFiles) {
            this.inspectNode(sourceFile, typeChecker, types, fullName);
        }
    }

    protected inspectNode(node: Node, typeChecker: Checker, allTypes: Map<string, Node>, fullName?: string): void {
        if (isVariableDeclaration(node)) {
            if (
                node.initializer?.kind === SyntaxKind.ArrowFunction ||
                node.initializer?.kind === SyntaxKind.FunctionExpression
            ) {
                this.inspectNode(node.initializer, typeChecker, allTypes, fullName);
            }

            return;
        }

        if (
            isInterfaceDeclaration(node) ||
            isClassDeclaration(node) ||
            isEnumDeclaration(node) ||
            isTypeAliasDeclaration(node)
        ) {
            if (
                !this.hasOtherName(node, fullName) &&
                (isEnumDeclaration(node) || !this.isGenericType(node)) &&
                (this.config?.expose === "all" ||
                    this.isExportType(node) ||
                    (Array.isArray(this.config?.expose) &&
                        this.config.expose.includes(this.getFullName(node, typeChecker))))
            ) {
                allTypes.set(this.getFullName(node, typeChecker), node);
                return;
            }
            return;
        }

        if (
            isFunctionDeclaration(node) ||
            isFunctionExpression(node) ||
            isArrowFunction(node) ||
            isConstructorTypeNode(node)
        ) {
            if (!this.hasOtherName(node, fullName)) {
                allTypes.set(this.getFullName(node, typeChecker), node);
            }
            return;
        }

        if (isExportSpecifier(node)) {
            const symbol = typeChecker.getExportSpecifierLocalTargetSymbol(node);
            if (this.hasOtherSymbolName(symbol, fullName)) {
                return;
            }

            const declarations = getDeclarations(symbol);

            if (declarations.length === 1) {
                const declaration = declarations[0];

                if (isImportSpecifier(declaration)) {
                    // Handling the `Foo` in `import { Foo } from "./lib"; export { Foo };`
                    const typeDeclarations = getDeclarations(typeChecker.getTypeAtLocation(declaration).getSymbol());

                    if (typeDeclarations.length === 1) {
                        this.inspectNode(typeDeclarations[0], typeChecker, allTypes, fullName);
                    }
                } else {
                    // Handling the `Bar` in `export { Bar } from './lib';`
                    this.inspectNode(declaration, typeChecker, allTypes, fullName);
                }
            }

            return;
        }

        if (isExportDeclaration(node)) {
            if (node.exportClause) {
                // export { Foo } from './lib' or export { Foo };
                // export * as Foo from './lib' should not import all exports
                node.exportClause.forEachChild((subnode) => this.inspectNode(subnode, typeChecker, allTypes, fullName));
                return;
            }

            // export * from './lib', the only export declaration without a clause
            const symbol = typeChecker.getSymbolAtLocation(node.moduleSpecifier!);

            // should never hit this (maybe type error in user's code)
            if (!symbol) {
                return;
            }

            for (const moduleExport of typeChecker.getExportsOfModule(symbol)) {
                if (this.hasOtherSymbolName(moduleExport, fullName)) {
                    continue;
                }

                for (const declaration of getDeclarations(moduleExport)) {
                    this.inspectNode(declaration, typeChecker, allTypes, fullName);
                }
            }

            return;
        }

        node.forEachChild((subnode) => this.inspectNode(subnode, typeChecker, allTypes, fullName));
    }

    protected isExportType(
        node: InterfaceDeclaration | ClassDeclaration | EnumDeclaration | TypeAliasDeclaration,
    ): boolean {
        if (!isExported(node)) {
            return false;
        }

        return this.config?.jsDoc === "none" || !hasJsDocTag(node, "internal");
    }

    /**
     * Declarations that have another name according to the syntax tree are skipped without asking the type checker
     * for their names.
     */
    protected hasOtherName(node: Node, fullName: string | undefined): boolean {
        if (fullName === undefined) {
            return false;
        }

        const localFullName = getLocalFullName(node);
        if (localFullName !== undefined) {
            return localFullName !== fullName;
        }

        const name = (node as Node & { name?: Node }).name;
        return !!name && isIdentifier(name) && isOtherName(name.text, fullName);
    }

    /**
     * Resolving the declarations of a symbol can fetch the syntax tree of their file. The declarations of a symbol
     * that is only a type or a function carry its name, unless it is a default export, so `hasOtherName` would skip
     * them all.
     */
    protected hasOtherSymbolName(symbol: TsSymbol | undefined, fullName: string | undefined): boolean {
        if (
            fullName === undefined ||
            !symbol?.flags ||
            symbol.flags & ~(SymbolFlags.Type | SymbolFlags.Function) ||
            symbol.escapedName === InternalSymbolName.Default
        ) {
            return false;
        }

        return isOtherName(symbol.name, fullName);
    }

    protected isGenericType(node: InterfaceDeclaration | ClassDeclaration | TypeAliasDeclaration): boolean {
        return !!(node.typeParameters && node.typeParameters.length > 0);
    }

    protected getFullName(node: Declaration, typeChecker: Checker): string {
        return getLocalFullName(node) ?? getFullyQualifiedName(typeChecker, symbolAtNode(node)!).replace(/".*"\./, "");
    }
}
