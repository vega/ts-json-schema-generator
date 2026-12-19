export interface MyObject {
    /**
     * Text.
     * @@custom value
     */
    singleLine: string;
    /**
     * Text.
     * @@custom value
     * more value
     */
    multiLine: string;
    /**
     * Text. @@custom value
     */
    inline: string;
    /**
     * Text.
     * @minimum 1
     * @@custom value
     */
    afterTag: number;
    /**
     * Text.
     * @title Title
     * @@custom value
     */
    afterTextTag: string;
    /**
     * @@custom value
     */
    withoutText: string;
    /**
     * Text with `@@custom code` and mail@@example.com.
     */
    notTags: string;
    /**
     * Text.
     * @@hidden
     */
    hidden: string;
}
