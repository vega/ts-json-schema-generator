import type { Program } from "typescript/sync";
import { BasicAnnotationsReader } from "../src/AnnotationsReader/BasicAnnotationsReader.js";
import { ExtendedAnnotationsReader } from "../src/AnnotationsReader/ExtendedAnnotationsReader.js";
import { ChainNodeParser } from "../src/ChainNodeParser.js";
import { CircularReferenceNodeParser } from "../src/CircularReferenceNodeParser.js";
import type { CompletedConfig } from "../src/Config.js";
import { ExposeNodeParser } from "../src/ExposeNodeParser.js";
import type { MutableParser } from "../src/MutableParser.js";
import type { NodeParser } from "../src/NodeParser.js";
import { AnnotatedNodeParser } from "../src/NodeParser/AnnotatedNodeParser.js";
import { AnyTypeNodeParser } from "../src/NodeParser/AnyTypeNodeParser.js";
import { ArrayLiteralExpressionNodeParser } from "../src/NodeParser/ArrayLiteralExpressionNodeParser.js";
import { ArrayNodeParser } from "../src/NodeParser/ArrayNodeParser.js";
import { AsExpressionNodeParser } from "../src/NodeParser/AsExpressionNodeParser.js";
import { BinaryExpressionNodeParser } from "../src/NodeParser/BinaryExpressionNodeParser.js";
import { BooleanLiteralNodeParser } from "../src/NodeParser/BooleanLiteralNodeParser.js";
import { BooleanTypeNodeParser } from "../src/NodeParser/BooleanTypeNodeParser.js";
import { CallExpressionParser } from "../src/NodeParser/CallExpressionParser.js";
import { ConditionalTypeNodeParser } from "../src/NodeParser/ConditionalTypeNodeParser.js";
import { NewExpressionParser } from "../src/NodeParser/NewExpressionParser.js";
import { ConstructorNodeParser } from "../src/NodeParser/ConstructorNodeParser.js";
import { EnumNodeParser } from "../src/NodeParser/EnumNodeParser.js";
import { ExpressionWithTypeArgumentsNodeParser } from "../src/NodeParser/ExpressionWithTypeArgumentsNodeParser.js";
import { FunctionNodeParser } from "../src/NodeParser/FunctionNodeParser.js";
import { HiddenNodeParser } from "../src/NodeParser/HiddenTypeNodeParser.js";
import { ImportTypeNodeParser } from "../src/NodeParser/ImportTypeNodeParser.js";
import { IndexedAccessTypeNodeParser } from "../src/NodeParser/IndexedAccessTypeNodeParser.js";
import { InferTypeNodeParser } from "../src/NodeParser/InferTypeNodeParser.js";
import { InterfaceAndClassNodeParser } from "../src/NodeParser/InterfaceAndClassNodeParser.js";
import { IntersectionNodeParser } from "../src/NodeParser/IntersectionNodeParser.js";
import { IntrinsicNodeParser } from "../src/NodeParser/IntrinsicNodeParser.js";
import { LiteralNodeParser } from "../src/NodeParser/LiteralNodeParser.js";
import { MappedTypeNodeParser } from "../src/NodeParser/MappedTypeNodeParser.js";
import { NamedTupleMemberNodeParser } from "../src/NodeParser/NamedTupleMemberNodeParser.js";
import { NeverTypeNodeParser } from "../src/NodeParser/NeverTypeNodeParser.js";
import { NullLiteralNodeParser } from "../src/NodeParser/NullLiteralNodeParser.js";
import { NumberLiteralNodeParser } from "../src/NodeParser/NumberLiteralNodeParser.js";
import { NumberTypeNodeParser } from "../src/NodeParser/NumberTypeNodeParser.js";
import { ObjectLiteralExpressionNodeParser } from "../src/NodeParser/ObjectLiteralExpressionNodeParser.js";
import { ObjectTypeNodeParser } from "../src/NodeParser/ObjectTypeNodeParser.js";
import { OptionalTypeNodeParser } from "../src/NodeParser/OptionalTypeNodeParser.js";
import { ParameterParser } from "../src/NodeParser/ParameterParser.js";
import { ParenthesizedNodeParser } from "../src/NodeParser/ParenthesizedNodeParser.js";
import { PrefixUnaryExpressionNodeParser } from "../src/NodeParser/PrefixUnaryExpressionNodeParser.js";
import { PropertyAccessExpressionParser } from "../src/NodeParser/PropertyAccessExpressionParser.js";
import { RestTypeNodeParser } from "../src/NodeParser/RestTypeNodeParser.js";
import { StringLiteralNodeParser } from "../src/NodeParser/StringLiteralNodeParser.js";
import { StringTemplateLiteralNodeParser } from "../src/NodeParser/StringTemplateLiteralNodeParser.js";
import { StringTypeNodeParser } from "../src/NodeParser/StringTypeNodeParser.js";
import { SymbolTypeNodeParser } from "../src/NodeParser/SymbolTypeNodeParser.js";
import { TupleNodeParser } from "../src/NodeParser/TupleNodeParser.js";
import { TypeAliasNodeParser } from "../src/NodeParser/TypeAliasNodeParser.js";
import { TypeLiteralNodeParser } from "../src/NodeParser/TypeLiteralNodeParser.js";
import { TypeofNodeParser } from "../src/NodeParser/TypeofNodeParser.js";
import { TypeOperatorNodeParser } from "../src/NodeParser/TypeOperatorNodeParser.js";
import { TypeReferenceNodeParser } from "../src/NodeParser/TypeReferenceNodeParser.js";
import { UndefinedTypeNodeParser } from "../src/NodeParser/UndefinedTypeNodeParser.js";
import { UnionNodeParser } from "../src/NodeParser/UnionNodeParser.js";
import { UnknownTypeNodeParser } from "../src/NodeParser/UnknownTypeNodeParser.js";
import { VoidTypeNodeParser } from "../src/NodeParser/VoidTypeNodeParser.js";
import type { SubNodeParser } from "../src/SubNodeParser.js";
import { TopRefNodeParser } from "../src/TopRefNodeParser.js";
import { SatisfiesNodeParser } from "../src/NodeParser/SatisfiesNodeParser.js";
import { PromiseNodeParser } from "../src/NodeParser/PromiseNodeParser.js";
import { SpreadElementNodeParser } from "../src/NodeParser/SpreadElementNodeParser.js";
import { IdentifierNodeParser } from "../src/NodeParser/IdentifierNodeParser.js";
import { AnnotatedTypeParser } from "../src/TypeParser/AnnotatedTypeParser.js";
import { CheckerTypeParser } from "../src/TypeParser/CheckerTypeParser.js";
import type { TypeParser } from "../src/TypeParser.js";
import { castArray } from "../src/Utils/castArray.js";

export type ParserAugmentor = (parser: MutableParser) => void;

export function createParser(program: Program, config: CompletedConfig, augmentor?: ParserAugmentor): NodeParser {
    const typeChecker = program.getProject().checker;
    const chainNodeParser = new ChainNodeParser(typeChecker, []);
    const typeParser = new CheckerTypeParser(
        typeChecker,
        chainNodeParser,
        config.additionalProperties,
        config.functions,
    );

    function withExpose(nodeParser: SubNodeParser): SubNodeParser {
        return new ExposeNodeParser(typeChecker, nodeParser, config.expose, config.jsDoc);
    }
    function withTopRef(nodeParser: NodeParser): NodeParser {
        const typeArr = castArray(config.type);
        // If we have multiple types, don't set a top-level $ref.
        const topRefFullName = typeArr && typeArr.length === 1 ? typeArr[0] : undefined;
        return new TopRefNodeParser(chainNodeParser, topRefFullName, config.topRef);
    }
    function withJsDoc(nodeParser: SubNodeParser): SubNodeParser {
        const extraTags = new Set(config.extraTags);
        if (config.jsDoc === "extended") {
            return new AnnotatedNodeParser(
                nodeParser,
                new ExtendedAnnotationsReader(
                    typeChecker,
                    extraTags,
                    config.markdownDescription,
                    config.fullDescription,
                ),
            );
        } else if (config.jsDoc === "basic") {
            return new AnnotatedNodeParser(nodeParser, new BasicAnnotationsReader(extraTags));
        } else {
            return nodeParser;
        }
    }
    function withJsDocTypes(parser: TypeParser): TypeParser {
        const extraTags = new Set(config.extraTags);
        if (config.jsDoc === "extended") {
            return new AnnotatedTypeParser(
                parser,
                new ExtendedAnnotationsReader(
                    typeChecker,
                    extraTags,
                    config.markdownDescription,
                    config.fullDescription,
                ),
            );
        } else if (config.jsDoc === "basic") {
            return new AnnotatedTypeParser(parser, new BasicAnnotationsReader(extraTags));
        } else {
            return parser;
        }
    }
    function withCircular(nodeParser: SubNodeParser): SubNodeParser {
        return new CircularReferenceNodeParser(nodeParser);
    }

    if (augmentor) {
        augmentor(chainNodeParser);
    }

    chainNodeParser
        .addNodeParser(new HiddenNodeParser(typeChecker))
        .addNodeParser(new StringTypeNodeParser())
        .addNodeParser(new SymbolTypeNodeParser())
        .addNodeParser(new NumberTypeNodeParser())
        .addNodeParser(new BooleanTypeNodeParser())
        .addNodeParser(new AnyTypeNodeParser())
        .addNodeParser(new UnknownTypeNodeParser())
        .addNodeParser(new VoidTypeNodeParser())
        .addNodeParser(new UndefinedTypeNodeParser())
        .addNodeParser(new NeverTypeNodeParser())
        .addNodeParser(new ObjectTypeNodeParser())
        .addNodeParser(new AsExpressionNodeParser(chainNodeParser))
        .addNodeParser(new BinaryExpressionNodeParser(chainNodeParser))
        .addNodeParser(new SatisfiesNodeParser(chainNodeParser))
        .addNodeParser(withJsDoc(new ParameterParser(chainNodeParser)))
        .addNodeParser(new StringLiteralNodeParser())
        .addNodeParser(new StringTemplateLiteralNodeParser(chainNodeParser))
        .addNodeParser(new IntrinsicNodeParser())
        .addNodeParser(new NumberLiteralNodeParser())
        .addNodeParser(new BooleanLiteralNodeParser())
        .addNodeParser(new NullLiteralNodeParser())
        .addNodeParser(new ObjectLiteralExpressionNodeParser(chainNodeParser, typeChecker, typeParser))
        .addNodeParser(new ArrayLiteralExpressionNodeParser(chainNodeParser))

        .addNodeParser(new PrefixUnaryExpressionNodeParser(chainNodeParser))

        .addNodeParser(new LiteralNodeParser(chainNodeParser))
        .addNodeParser(new ParenthesizedNodeParser(chainNodeParser))

        .addNodeParser(new PromiseNodeParser(typeChecker, chainNodeParser, typeParser))
        .addNodeParser(new TypeReferenceNodeParser(typeChecker, chainNodeParser))
        .addNodeParser(new ImportTypeNodeParser(typeChecker, chainNodeParser))
        .addNodeParser(new ExpressionWithTypeArgumentsNodeParser(typeChecker, chainNodeParser))
        .addNodeParser(new IndexedAccessTypeNodeParser(typeChecker, withJsDoc(chainNodeParser)))
        .addNodeParser(new InferTypeNodeParser(typeChecker, chainNodeParser))
        .addNodeParser(new TypeofNodeParser(typeChecker, chainNodeParser))
        .addNodeParser(new MappedTypeNodeParser(chainNodeParser, config.additionalProperties))
        .addNodeParser(new ConditionalTypeNodeParser(typeChecker, chainNodeParser))
        .addNodeParser(new TypeOperatorNodeParser(chainNodeParser))

        .addNodeParser(new UnionNodeParser(typeChecker, chainNodeParser))
        .addNodeParser(new IntersectionNodeParser(typeChecker, chainNodeParser))
        .addNodeParser(new TupleNodeParser(typeChecker, chainNodeParser))
        .addNodeParser(new NamedTupleMemberNodeParser(chainNodeParser))
        .addNodeParser(new OptionalTypeNodeParser(chainNodeParser))
        .addNodeParser(new RestTypeNodeParser(chainNodeParser))
        .addNodeParser(new IdentifierNodeParser(chainNodeParser, typeChecker))
        .addNodeParser(new SpreadElementNodeParser(chainNodeParser))

        .addNodeParser(new CallExpressionParser(typeChecker, chainNodeParser, typeParser))
        .addNodeParser(new NewExpressionParser(typeChecker, chainNodeParser, typeParser))
        .addNodeParser(new PropertyAccessExpressionParser(typeChecker, chainNodeParser))

        .addNodeParser(withCircular(withExpose(withJsDoc(new TypeAliasNodeParser(typeChecker, chainNodeParser)))))
        .addNodeParser(withExpose(withJsDoc(new EnumNodeParser(typeChecker))))
        .addNodeParser(
            withCircular(
                withExpose(
                    withJsDoc(
                        new InterfaceAndClassNodeParser(
                            typeChecker,
                            withJsDoc(chainNodeParser),
                            config.additionalProperties,
                            withJsDocTypes(typeParser),
                        ),
                    ),
                ),
            ),
        )
        .addNodeParser(
            withCircular(
                withExpose(
                    withJsDoc(
                        new TypeLiteralNodeParser(typeChecker, withJsDoc(chainNodeParser), config.additionalProperties),
                    ),
                ),
            ),
        )

        .addNodeParser(new ArrayNodeParser(chainNodeParser));

    if (config.functions !== "fail") {
        chainNodeParser
            .addNodeParser(new ConstructorNodeParser(chainNodeParser, config.functions))
            .addNodeParser(new FunctionNodeParser(chainNodeParser, config.functions));
    }

    return withTopRef(chainNodeParser);
}

/**
 * Creates a parser for types of the TypeScript type checker, for example for the inferred return type of a function.
 *
 * @param program - The program that the types belong to.
 * @param config - The generator config.
 * @param nodeParser - The parser that is used for the declarations that the types refer to.
 */
export function createTypeParser(
    program: Program,
    config: CompletedConfig,
    nodeParser: NodeParser = createParser(program, config),
): TypeParser {
    return new CheckerTypeParser(
        program.getProject().checker,
        nodeParser,
        config.additionalProperties,
        config.functions,
    );
}
