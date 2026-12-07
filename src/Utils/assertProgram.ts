import { version } from "typescript";
import { Program } from "typescript/sync";
import { BuildError } from "../Error/Errors.js";

/**
 * Nodes of a program from another copy of `typescript` fail the `instanceof` checks of the API, so symbols could not
 * be looked up and JSDoc and exports would silently go missing.
 */
export function assertProgram(program: Program): void {
    if (!(program instanceof Program)) {
        throw new BuildError({
            messageText:
                `The program was not created with the copy of "typescript" that ts-json-schema-generator uses ` +
                `(${version}). Make sure that only one copy of "typescript" is installed, or create the program ` +
                `with the "tsApi" export of ts-json-schema-generator.`,
        });
    }
}
