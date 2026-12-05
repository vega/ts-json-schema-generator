import type { NodeParser } from "../NodeParser.js";
import * as ts from "typescript/ast";
import type { Checker } from "typescript/sync";
import type { Context } from "../NodeParser.js";
import type { SubNodeParser } from "../SubNodeParser.js";
import type { BaseType } from "../Type/BaseType.js";
import { getKey } from "../Utils/nodeKey.js";
import { ObjectProperty, ObjectType } from "../Type/ObjectType.js";
import { UnknownNodeError } from "../Error/Errors.js";
import { IntersectionType } from "../Type/IntersectionType.js";
import type { TypeParser } from "../TypeParser.js";

export class ObjectLiteralExpressionNodeParser implements SubNodeParser {
    public constructor(
        protected childNodeParser: NodeParser,
        protected checker: Checker,
        protected typeParser: TypeParser,
    ) {}

    public supportsNode(node: ts.ObjectLiteralExpression): boolean {
        return node.kind === ts.SyntaxKind.ObjectLiteralExpression;
    }

    public createType(node: ts.ObjectLiteralExpression, context: Context): BaseType {
        const spreadAssignments: ts.SpreadAssignment[] = [];
        const properties: ts.ObjectLiteralElementLike[] = [];

        for (const prop of node.properties) {
            if (ts.isSpreadAssignment(prop)) {
                spreadAssignments.push(prop);
            } else {
                properties.push(prop);
            }
        }

        const parsedProperties = this.parseProperties(properties, context);
        const object = new ObjectType(`object-${getKey(node, context)}`, [], parsedProperties, false);

        if (!spreadAssignments.length) {
            return object;
        }

        const types: BaseType[] = [object];

        for (const spread of spreadAssignments) {
            types.push(this.typeParser.createType(this.checker.getTypeAtLocation(spread.expression), spread, context));
        }

        return new IntersectionType(types);
    }

    private parseProperties(properties: ts.ObjectLiteralElementLike[], context: Context): ObjectProperty[] {
        return properties.flatMap((t): ObjectProperty[] | ObjectProperty => {
            // parsed previously
            if (ts.isSpreadAssignment(t)) {
                return [];
            }

            if (!t.name) {
                throw new UnknownNodeError(t);
            }

            let type: BaseType;

            if (ts.isShorthandPropertyAssignment(t)) {
                type = this.typeParser.createType(this.checker.getTypeAtLocation(t), t, context);
            } else if (ts.isPropertyAssignment(t)) {
                type = this.childNodeParser.createType(t.initializer, context);
            } else {
                type = this.childNodeParser.createType(t, context);
            }

            return new ObjectProperty(t.name.getText(), type, t.postfixToken?.kind !== ts.SyntaxKind.QuestionToken);
        });
    }
}
