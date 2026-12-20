import type { OtherBox } from "./other";

export interface Box<T> {
    value: T;
}

/** A primary color. */
type Color = "red" | "blue";
type Pair<T> = [T, T];
type Point = { x: number };
type Label = { name: string };
type Tree = { children: Box<Tree[]> };

export interface Root {
    color: Box<Color | null>;
    pairs: Box<Pair<Color>[]>;
    point: Box<Point & Label>;
    tuple: Box<[Color?, ...Color[]]>;
    tree: Tree;
    other: OtherBox;
}
