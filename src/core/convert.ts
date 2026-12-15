import { emitTypeScript, type EmitOptions, type EmitResult } from './emit';
import { inferDocument } from './infer';
import { parseSource } from './parser';

export interface ConvertOptions extends EmitOptions {
  /** Prefer a name found around the input (e.g. `const user = {...}`) over rootName. */
  preferSourceName?: boolean;
  /** Name inferred from the editor context, e.g. when only the value is selected. */
  sourceNameOverride?: string;
}

export interface ConvertResult extends EmitResult {
  inputLength: number;
  /** Name found in the source wrapper/context, if any. */
  sourceName?: string;
}

/**
 * Convert JSON / JSONC / a JS object literal, or an existing TypeScript
 * declaration, into TypeScript type declarations.
 * Throws {@link import('./parser').ParseError} on invalid input.
 */
export function convertToTypeScript(source: string, options: ConvertOptions): ConvertResult {
  const document = parseSource(source);
  const sourceName = options.sourceNameOverride ?? document.sourceName;
  const rootName = options.preferSourceName && sourceName ? sourceName : options.rootName;

  if (document.passthrough !== undefined) {
    // Input is already TypeScript: keep it as written instead of failing.
    return {
      code: `${document.passthrough.trimEnd()}\n`,
      rootName,
      typeCount: 1,
      inputLength: source.length,
      sourceName
    };
  }

  const type = inferDocument(document);
  const result = emitTypeScript(
    type,
    document.leading,
    { ...options, rootName },
    {
      typeParameters: document.typeParameters,
      heritage: document.heritage
    }
  );
  return { ...result, inputLength: source.length, sourceName };
}

export * from './emit';
export * from './infer';
export * from './naming';
export * from './parser';
