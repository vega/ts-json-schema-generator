export interface Base {
    /**
     * Base comment.
     */
    foo: number;

    /**
     * Base comment.
     */
    bar: number;

    /**
     * Base comment.
     */
    baz: number;
}

export interface MyInterface extends Base {
    /**
     * Interface comment.
     * @inheritDoc
     */
    foo: number;

    /**
     * @inheritDoc
     */
    bar: number;

    /**
     * Interface comment.
     * @inheritdoc
     */
    baz: number;
}

export class BaseClass {
    /**
     * Base comment.
     */
    foo = 1;
}

export class MyClass extends BaseClass {
    /**
     * Class comment.
     * @inheritDoc
     */
    override foo = 2;

    /**
     * Class comment.
     * @inheritDoc
     */
    bar = 3;
}

export interface MyObject {
    interface: MyInterface;
    class: MyClass;
}
