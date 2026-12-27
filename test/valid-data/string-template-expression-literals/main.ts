type OK = "ok";
type Result = OK | "fail" | `abort`;
type PrivateResultId = `__${Result}_id`;
type OK_ID = `id_${OK}`;
type Num = `${number}%`;
type Bool = `${boolean}!`;
type Wifi = `wifi${number}`;
type Mode = `${string}-${"on" | "off"}`;
type One = `${string}-${"on"}`;
type AnyText = `${string}`;
type Big = `${bigint}`;
type Dotted = `${string}.id`;

export interface MyObject {
    foo: Result;
    _foo: PrivateResultId;
    ok: OK_ID;
    num: Num;
    bool: Bool;
    wifi: Wifi;
    wifiMap: Record<Wifi, number>;
    mode: Mode;
    one: One;
    anyText: AnyText;
    big: Big;
    dotted: Dotted;
}
