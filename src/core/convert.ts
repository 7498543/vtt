import { emitTypeScript, type EmitOptions, type EmitResult } from './emit';
import { inferDocument } from './infer';
import { parseSource } from './parser';

export type ConvertOptions = EmitOptions;

export interface ConvertResult extends EmitResult {
  inputLength: number;
}

/**
 * Convert JSON / JSONC / a JS object literal into TypeScript type declarations.
 * Throws {@link import('./parser').ParseError} on invalid input.
 */
export function convertToTypeScript(source: string, options: ConvertOptions): ConvertResult {
  const document = parseSource(source);
  const type = inferDocument(document);
  const result = emitTypeScript(type, document.leading, options);
  return { ...result, inputLength: source.length };
}

export * from './emit';
export * from './infer';
export * from './naming';
export * from './parser';