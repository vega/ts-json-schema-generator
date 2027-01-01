interface DefaultExport {
    a: string;
}

interface NamedExport {
    b: number;
}

interface Hidden {
    hidden: boolean;
}

export default DefaultExport;
export { NamedExport };
