export interface ExportedType {
    exportedValue: string;
}

interface PrivateExposedType {
    privateExposedValue: number;
}

interface PrivateUnexposedType {
    privateUnexposedValue: boolean;
}

/** @internal */
export interface InternalExposedType {
    internalValue: string;
}

interface MyObject {
    exportedType: ExportedType;
    privateExposedType: PrivateExposedType;
    privateUnexposedType: PrivateUnexposedType;
    internalExposedType: InternalExposedType;
}
