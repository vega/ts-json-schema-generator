export abstract class BaseType {
    /**
     * Two types with the same id are the same type. The id of an object does not change, so results are cached by it
     * and a type made of other types caches its own. A reference gets its id when it is resolved.
     */
    public abstract getId(): string;

    /**
     * Get the definition name of the type. Override for non-basic types.
     */
    public getName(): string {
        return this.getId();
    }
}
