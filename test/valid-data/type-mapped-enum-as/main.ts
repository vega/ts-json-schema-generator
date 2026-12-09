enum Event {
    Click = "click",
    Hover = "hover",
    Focus = "focus",
}

export type MyObject = {
    renamed: { [K in Event as `on${Capitalize<K>}`]: string };
    filtered: { [K in Event as Exclude<K, Event.Focus>]: number };
};
