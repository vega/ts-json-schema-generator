import { getJSDocCommentsAndTags, isJSDoc, type Node } from "typescript/ast";
import { getJsDocText } from "./jsDocTags.js";

export function getFullDescription(node: Node): string | undefined {
    const sourceFile = node.getSourceFile();
    const jsDocNodes = getJSDocCommentsAndTags(node);

    if (!jsDocNodes || jsDocNodes.length === 0) {
        return undefined;
    }

    let rawText = "";

    for (const jsDoc of jsDocNodes) {
        rawText += (isJSDoc(jsDoc) ? getJsDocText(jsDoc) : jsDoc.getFullText(sourceFile)) + "\n";
    }

    rawText = rawText.trim();

    return getTextWithoutStars(rawText).trim();
}

function getTextWithoutStars(inputText: string) {
    const innerTextWithStars = inputText.replace(/^\/\*\*[^\S\n]*\n?/, "").replace(/(\r?\n)?[^\S\n]*\*\/$/, "");

    return innerTextWithStars
        .split(/\n/)
        .map((line) => {
            const trimmedLine = line.trimStart();

            if (trimmedLine[0] !== "*") {
                return line;
            }

            const textStartPos = trimmedLine[1] === " " ? 2 : 1;

            return trimmedLine.slice(textStartPos);
        })
        .join("\n");
}
