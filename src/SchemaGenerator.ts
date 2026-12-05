import * as ts from "typescript/ast";
import type { Checker, Program } from "typescript/sync";
import type { Config } from "./Config.js";
import { MultipleDefinitionsError, RootlessError, UnhandledError } from "./Error/Errors.js";
import { Context, type NodeParser } from "./NodeParser.js";
import type { Definition } from "./Schema/Definition.js";
import type { Schema } from "./Schema/Schema.js";
import type { BaseType } from "./Type/BaseType.js";
import { DefinitionType } from "./Type/DefinitionType.js";
import type { TypeFormatter } from "./TypeFormatter.js";
import type { StringMap } from "./Utils/StringMap.js";
import { AnnotatedType } from "./Type/AnnotatedType.js";
import { hasJsDocTag } from "./Utils/hasJsDocTag.js";
import { removeUnreachable } from "./Utils/removeUnreachable.js";
import { castArray } from "./Utils/castArray.js";
import { isExported } from "./Utils/isExported.js";
import { symbolAtNode } from "./Utils/symbolAtNode.js";
import { getDeclarations } from "./Utils/symbolDeclarations.js";
import { getFullyQualifiedName } from "./Utils/checkerCache.js";
import { getLocalFullName } from "./Utils/getLocalFullName.js";

export class SchemaGenerator {
    public constructor(
        protected readonly program: Program,
        protected readonly nodeParser: NodeParser,
        protected readonly typeFormatter: TypeFormatter,
        protected readonly config?: Config,
    ) {}

    public createSchema(fullNames?: string | string[]): Schema {
        const rootNodes = this.getRootNodes(castArray(fullNames));
        return this.createSchemaFromNodes(rootNodes);
    }

    public createSchemaFromNodes(rootNodes: ts.Node[]): Schema {
        const roots = rootNodes.map((rootNode) => ({
            rootNode: rootNode,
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
            ...(this.config?.schemaId ? { $id: this.config.schemaId } : {}),
            $schema: "http://json-schema.org/draft-07/schema#",
            ...(rootTypeDefinition ?? {}),
            definitions: reachableDefinitions,
        };
    }

    protected getRootNodes(fullNames: string[] | undefined): ts.Node[] {
        // ["*"] means generate everything.
        if (fullNames && fullNames.includes("*") && fullNames.length > 1) {
            throw new Error("Cannot mix '*' with specific type names");
        }

        const generateAll = !fullNames || fullNames.length === 0 || (fullNames.length === 1 && fullNames[0] === "*");
        if (!generateAll) {
            return fullNames.map((name) => this.findNamedNode(name));
        }

        const rootSourceFiles = this.getSourceFiles(this.program.getRootFileNames());
        const rootNodes = new Map<string, ts.Node>();
        this.appendTypes(rootSourceFiles, this.getTypeChecker(), rootNodes);
        return [...rootNodes.values()];
    }

    protected findNamedNode(fullName: string): ts.Node {
        const typeChecker = this.getTypeChecker();
        const allTypes = new Map<string, ts.Node>();
        const { projectFiles, externalFiles } = this.partitionFiles();

        // Loading a source file is a request to the compiler. The type is usually declared in or exported from a
        // root file. The other files of the project, and then external files such as the default library of
        // TypeScript, are only loaded when it is not.
        for (const fileNames of [this.program.getRootFileNames(), projectFiles, externalFiles]) {
            this.appendTypes(this.getSourceFiles(fileNames), typeChecker, allTypes, fullName);

            if (allTypes.has(fullName)) {
                return allTypes.get(fullName)!;
            }
        }

        throw new RootlessError(fullName);
    }

    protected getRootTypeDefinition(rootType: BaseType, rootNode: ts.Node): Definition {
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
        const baseIds = new Map<string, string>();
        for (const child of children) {
            const name = child.getName();
            const previousId = ids.get(name);
            // Strip def- prefixes from IDs. DefinitionType.getId() returns "def-{innerType.getId()}"
            // and for generic types, nested DefinitionTypes also add def- prefixes. Stripping all
            // of them normalizes the comparison for types that may be wrapped differently.
            const childId = child.getId().replace(/def-/g, "");
            // Also track the base type ID (without AnnotatedType wrapper) to handle cases where
            // the same type appears with different annotations (e.g., a discriminated union type
            // referenced directly vs from a property - one has @discriminator annotation, one doesn't)
            const innerType = child.getType();
            const baseChildId = (innerType instanceof AnnotatedType ? innerType.getType() : innerType).getId();
            const previousBaseId = baseIds.get(name);

            if (previousId && childId !== previousId) {
                // Check if the base type (without annotations) matches - if so, it's just
                // annotation differences, not truly different types
                if (previousBaseId === baseChildId) {
                    continue;
                }
                throw new MultipleDefinitionsError(
                    name,
                    child,
                    children.find((c) => c.getId().replace(/def-/g, "") === previousId),
                );
            }
            ids.set(name, childId);
            baseIds.set(name, baseChildId);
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

    protected getSourceFiles(fileNames: readonly string[]): ts.SourceFile[] {
        return fileNames
            .map((fileName) => this.program.getSourceFile(fileName))
            .filter((sourceFile): sourceFile is ts.SourceFile => sourceFile !== undefined);
    }

    /**
     * Splits the files of the program into the files of the project and external files, such as dependencies and
     * the default library of TypeScript.
     */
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

    /**
     * @param fullName - If set, only the types with this name are of interest and other types can be skipped.
     */
    protected appendTypes(
        sourceFiles: readonly ts.SourceFile[],
        typeChecker: Checker,
        types: Map<string, ts.Node>,
        fullName?: string,
    ): void {
        for (const sourceFile of sourceFiles) {
            this.inspectNode(sourceFile, typeChecker, types, fullName);
        }
    }

    /**
     * @param fullName - If set, only the types with this name are of interest and other types can be skipped.
     */
    protected inspectNode(
        node: ts.Node,
        typeChecker: Checker,
        allTypes: Map<string, ts.Node>,
        fullName?: string,
    ): void {
        if (ts.isVariableDeclaration(node)) {
            if (
                node.initializer?.kind === ts.SyntaxKind.ArrowFunction ||
                node.initializer?.kind === ts.SyntaxKind.FunctionExpression
            ) {
                this.inspectNode(node.initializer, typeChecker, allTypes, fullName);
            }

            return;
        }

        if (
            ts.isInterfaceDeclaration(node) ||
            ts.isClassDeclaration(node) ||
            ts.isEnumDeclaration(node) ||
            ts.isTypeAliasDeclaration(node)
        ) {
            if (
                !this.hasOtherName(node, fullName) &&
                !this.isGenericType(node as ts.TypeAliasDeclaration) &&
                (this.config?.expose === "all" || this.isExportType(node))
            ) {
                allTypes.set(this.getFullName(node, typeChecker), node);
                return;
            }
            return;
        }

        if (
            ts.isFunctionDeclaration(node) ||
            ts.isFunctionExpression(node) ||
            ts.isArrowFunction(node) ||
            ts.isConstructorTypeNode(node)
        ) {
            if (!this.hasOtherName(node, fullName)) {
                allTypes.set(this.getFullName(node, typeChecker), node);
            }
            return;
        }

        if (ts.isExportSpecifier(node)) {
            const declarations = getDeclarations(typeChecker.getExportSpecifierLocalTargetSymbol(node));

            if (declarations.length === 1) {
                const declaration = declarations[0];

                if (ts.isImportSpecifier(declaration)) {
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

        if (ts.isExportDeclaration(node)) {
            if (!ts.isExportDeclaration(node)) {
                return;
            }

            if (node.exportClause) {
                // export { Foo } from './lib' or export { Foo };
                // export * as Foo from './lib' should not import all exports
                node.exportClause.forEachChild((subnode) => this.inspectNode(subnode, typeChecker, allTypes, fullName));
                return;
            }

            if (!node.moduleSpecifier) {
                return;
            }

            // export * from './lib'
            const symbol = typeChecker.getSymbolAtLocation(node.moduleSpecifier);

            // should never hit this (maybe type error in user's code)
            if (!symbol) {
                return;
            }

            // The module symbol includes the exports of all of its declarations (module augmentation can result
            // in more than one source file).
            for (const moduleExport of typeChecker.getExportsOfModule(symbol)) {
                for (const declaration of getDeclarations(moduleExport)) {
                    this.inspectNode(declaration, typeChecker, allTypes, fullName);
                }
            }

            return;
        }

        node.forEachChild((subnode) => this.inspectNode(subnode, typeChecker, allTypes, fullName));
    }

    protected isExportType(
        node: ts.InterfaceDeclaration | ts.ClassDeclaration | ts.EnumDeclaration | ts.TypeAliasDeclaration,
    ): boolean {
        // Whether a declaration is exported is known from the syntax tree. Reading the tags needs its symbol.
        if (!isExported(node)) {
            return false;
        }

        return this.config?.jsDoc === "none" || !hasJsDocTag(node, "internal");
    }

    /**
     * Checks whether it is known from the syntax tree that a declaration does not have the name that is searched.
     * Declarations with another name can be skipped without asking the type checker for their names.
     */
    protected hasOtherName(node: ts.Node, fullName: string | undefined): boolean {
        if (fullName === undefined) {
            return false;
        }

        const localFullName = getLocalFullName(node);
        if (localFullName !== undefined) {
            return localFullName !== fullName;
        }

        // The fully qualified name of a named declaration ends with its name, for example `Namespace.Name`.
        const name = (node as ts.Node & { name?: ts.Node }).name;
        if (name && ts.isIdentifier(name)) {
            return fullName !== name.text && !fullName.endsWith(`.${name.text}`);
        }

        return false;
    }

    protected isGenericType(node: ts.TypeAliasDeclaration): boolean {
        return !!(node.typeParameters && node.typeParameters.length > 0);
    }

    protected getFullName(node: ts.Declaration, typeChecker: Checker): string {
        return getLocalFullName(node) ?? getFullyQualifiedName(typeChecker, symbolAtNode(node)!).replace(/".*"\./, "");
    }
}
