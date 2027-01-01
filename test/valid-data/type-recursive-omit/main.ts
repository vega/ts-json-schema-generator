export interface Comment {
    text: string;
    reply: Omit<Comment, "reply">;
}

interface Base {
    id?: string;
    left?: number;
    textContent?: Omit<TextOption, "clipPath">;
}

interface Displayable extends Base {
    z?: number;
}

export interface TextOption extends Omit<Displayable, "textContent"> {
    type?: "text";
    clipPath?: boolean;
}

export interface Root {
    base?: Base;
}
