export enum FieldKind {
    Text = "text",
    Date = "date",
    URL = "url",
    Array = "array",
}

export type Shade = "light" | "dark";

declare function getKind(): FieldKind | undefined;
declare function getKinds(): FieldKind[];
declare function getShade(): Shade | null;

export class Field {
    kind = getKind();
    kinds = getKinds();
    shade = getShade();
    readonly fixed = FieldKind.Date;
}
