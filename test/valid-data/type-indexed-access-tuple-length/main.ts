type Pair = [string, number];
type WithOptional = [string, number?];
type WithRest = [string, ...number[]];

export interface MyObject {
    empty: []["length"];
    pair: Pair["length"];
    optional: WithOptional["length"];
    rest: WithRest["length"];
}
