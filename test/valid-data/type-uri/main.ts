type MyURL = URL;

export interface MyObject {
    stringOrUrl: string | URL;
    url: URL;
    urlAlias: MyURL;
}
