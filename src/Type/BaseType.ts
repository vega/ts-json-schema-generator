export abstract class BaseType {
    /**
     * Two types with the same id are the same type. The id of an object does not change, so results are cached by it
     * and a type made of other types caches its own. A reference gets its id when it is resolved.
     */
    public abstract getId(): string;

    /**
     * Whether the id is made of everything the type holds, so that a cache can key the type by its id instead of by the
     * object. Not every id is: every `FunctionType` has the id `function`, so keyed by id, `ReturnType<A["f"]>` and
     * `ReturnType<A["g"]>` would get the same entry, and so would every alias whose arguments have such an id. A type
     * that does not override this is keyed as an object.
     */
    public hasStructuralId(): boolean {
        return false;
    }

    /**
     * Get the definition name of the type. Override for non-basic types.
     */
    public getName(): string {
        return this.getId();
    }
}
