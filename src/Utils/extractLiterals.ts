import { UnknownTypeError } from "../Error/Errors.js";
import { AliasType } from "../Type/AliasType.js";
import type { BaseType } from "../Type/BaseType.js";
import { BooleanType } from "../Type/BooleanType.js";
import { DefinitionType } from "../Type/DefinitionType.js";
import { EnumType } from "../Type/EnumType.js";
import { LiteralType } from "../Type/LiteralType.js";
import { UnionType } from "../Type/UnionType.js";
import { derefAnnotatedType } from "./derefType.js";

/**
 * Yields the values of the literals, and the members that are not literals as they are.
 */
function* _extractLiterals(type: BaseType): Iterable<string | BaseType> {
    if (!type) {
        return;
    }

    const dereffedType = derefAnnotatedType(type);

    if (dereffedType instanceof LiteralType) {
        yield dereffedType.getValue().toString();
        return;
    }

    if (dereffedType instanceof UnionType || dereffedType instanceof EnumType) {
        for (const t of dereffedType.getTypes()) {
            yield* _extractLiterals(t);
        }

        return;
    }

    if (dereffedType instanceof AliasType || dereffedType instanceof DefinitionType) {
        yield* _extractLiterals(dereffedType.getType());
        return;
    }

    if (dereffedType instanceof BooleanType) {
        yield* _extractLiterals(new UnionType([new LiteralType("true"), new LiteralType("false")]));
        return;
    }

    yield dereffedType;
}

export function extractLiterals(type: BaseType): string[] {
    const values = [..._extractLiterals(type)];
    const other = values.find((value) => typeof value !== "string");

    if (other) {
        throw new UnknownTypeError(other);
    }

    return values as string[];
}

/**
 * Like `extractLiterals`, but returns undefined when a member is not a literal.
 */
export function tryExtractLiterals(type: BaseType): string[] | undefined {
    const values = [..._extractLiterals(type)];

    return values.every((value) => typeof value === "string") ? values : undefined;
}
