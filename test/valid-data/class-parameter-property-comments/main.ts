export class Base {
    /** The name of the base class. */
    name: string = "";
}

// A comment that is not part of the documentation.
/** A class with parameter properties. */
export class MyObject extends Base {
    constructor(
        public name: string,
        /**
         * The age.
         *
         * @minimum 0
         */
        public age: number,
    ) {
        super();
    }
}
