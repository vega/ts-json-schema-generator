type MyRegExp = RegExp;

export interface MyObject {
    regexp: RegExp;
    regexpAlias: MyRegExp;
    regexpOrNumber: RegExp | number;
    stringOrRegexp: string | RegExp;
}
