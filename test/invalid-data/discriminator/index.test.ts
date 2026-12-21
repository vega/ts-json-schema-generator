import { it } from "node:test";
import { assertInvalidSchema } from "../../utils";

const errors: Record<string, string | RegExp> = {
    NotAUnion: /^Cannot assign discriminator tag to type: \S+\. This tag can only be assigned to union types\.$/,
    // tests #1494 bug
    SameKind: 'Cannot discriminate (A|B) by "type": the property does not tell its members apart.',
    MisspelledProperty: 'Cannot discriminate (A|B) by "typo": the property does not tell its members apart.',
    MisspelledSingleMember: 'Cannot discriminate (A|null) by "typo": the property does not tell its members apart.',
    NoLiterals: 'Cannot discriminate (C|D) by "kind": the property does not tell its members apart.',
    EmptyTag: "The discriminator tag must name a property.",
};

for (const [type, message] of Object.entries(errors)) {
    it(`invalid-data - discriminator - ${type}`, assertInvalidSchema("discriminator", type, message));
}
