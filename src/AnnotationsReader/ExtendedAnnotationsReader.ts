import json5 from "json5";
import type * as ts from "typescript/ast";
import type { Checker } from "typescript/sync";
import { getDocumentationComment, getJsDocTags } from "../Utils/jsDocTags.js";
import type { Annotations } from "../Type/AnnotatedType.js";
import { symbolAtNode } from "../Utils/symbolAtNode.js";
import { getFullDescription } from "../Utils/getFullDescription.js";
import { BasicAnnotationsReader } from "./BasicAnnotationsReader.js";

export class ExtendedAnnotationsReader extends BasicAnnotationsReader {
    public constructor(
        private typeChecker: Checker,
        extraTags?: Set<string>,
        private markdownDescription?: boolean,
        private fullDescription?: boolean,
    ) {
        super(extraTags);
    }

    public getAnnotations(node: ts.Node): Annotations | undefined {
        const annotations: Annotations = {
            ...this.getDescriptionAnnotation(node),
            ...this.getTypeAnnotation(node),
            ...this.getExampleAnnotation(node),
            ...super.getAnnotations(node),
        };
        return Object.keys(annotations).length ? annotations : undefined;
    }

    public isNullable(node: ts.Node): boolean {
        const symbol = symbolAtNode(node);
        if (!symbol) {
            return false;
        }

        const jsDocTags = getJsDocTags(symbol);
        if (!jsDocTags.length) {
            return false;
        }

        return jsDocTags.some((tag) => tag.name === "nullable");
    }

    private getDescriptionAnnotation(node: ts.Node): Annotations | undefined {
        const symbol = symbolAtNode(node);
        if (!symbol) {
            return undefined;
        }

        const annotations: { description?: string; markdownDescription?: string; fullDescription?: string } = {};

        const comment = getDocumentationComment(symbol, this.typeChecker);

        if (comment) {
            const markdownDescription = comment.replace(/\r/g, "").trim();

            annotations.description = markdownDescription.replace(/(?<=[^\n])\n(?=[^\n*-])/g, " ").trim();

            if (this.markdownDescription) {
                annotations.markdownDescription = markdownDescription;
            }
        }

        if (this.fullDescription) {
            const fullDescription = getFullDescription(node)?.trim();
            if (fullDescription) {
                annotations.fullDescription = fullDescription;
            }
        }

        return Object.keys(annotations).length ? annotations : undefined;
    }

    private getTypeAnnotation(node: ts.Node): Annotations | undefined {
        const symbol = symbolAtNode(node);
        if (!symbol) {
            return undefined;
        }

        const jsDocTags = getJsDocTags(symbol);
        if (!jsDocTags.length) {
            return undefined;
        }

        const jsDocTag = jsDocTags.find((tag) => tag.name === "asType");
        if (!jsDocTag) {
            return undefined;
        }

        const text = jsDocTag.text;
        return { type: text };
    }
    /**
     * Attempts to gather examples from the @-example jsdoc tag.
     * See https://tsdoc.org/pages/tags/example/
     */
    private getExampleAnnotation(node: ts.Node): Annotations | undefined {
        const symbol = symbolAtNode(node);
        if (!symbol) {
            return undefined;
        }

        const jsDocTags = getJsDocTags(symbol);
        if (!jsDocTags.length) {
            return undefined;
        }

        const examples: unknown[] = [];
        for (const example of jsDocTags.filter((tag) => tag.name === "example")) {
            const text = example.text;
            try {
                examples.push(json5.parse(text));
            } catch {
                // ignore examples which don't parse to valid JSON
                // This could be improved to support a broader range of usages,
                // such as if the example has a title (as explained in the tsdoc spec).
            }
        }

        if (examples.length === 0) {
            return undefined;
        }

        return { examples };
    }
}
