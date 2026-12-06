export class Foo {}

export interface MyObject {
    /**
     * @see Foo
     */
    seeName: string;
    /**
     * @see Foo.bar some text
     */
    seeQualifiedName: string;
    /**
     * @see {@link Foo} for details
     */
    seeLink: string;
    /**
     * @see https://example.com/a?b=c
     */
    seeUrl: string;
    /**
     * @throws {Error} when x
     */
    throwsTypeAndText: string;
    /**
     * @throws {Error}
     */
    throwsType: string;
    /**
     * @throws when y
     */
    throwsText: string;
    /**
     * @satisfies {Foo} text
     */
    satisfies: string;
    /**
     * @param {string} p the p
     */
    param: string;
    /**
     * @returns {number} the result
     */
    returns: string;
    /**
     * @template {string} T, U text
     */
    template: string;
    /**
     * @augments Foo text
     */
    augments: string;
    /**
     * @implements {Foo} text
     */
    implements: string;
}
