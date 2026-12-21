/**
 * The mark of a chart.
 *
 * @title Mark
 */
export const Mark = {
    arc: "arc",
    area: "area",
} as const;

export type Mark = keyof typeof Mark;

export interface MyObject {
    mark: Mark;
}
