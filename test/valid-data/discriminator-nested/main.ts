type RedCat = { color: "red" };
type AshCat = { color: "ash" };

/**
 * @discriminator color
 */
type Cat = AshCat | RedCat;

/**
 * @discriminator animal
 */
export type Pet = ({ animal: "cat" } & Cat) | { animal: "dog" };
