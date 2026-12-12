import ts from 'typescript';

export interface CompilerResponse { ok: boolean; code: string; diagnostics: string[] }

/** Single-file TypeScript transpilation. This intentionally does not claim semantic project type-checking. */
export function compileSingleTypeScriptFile(source: string): CompilerResponse {
  try {
    const file = ts.createSourceFile('main.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    if (ts.isExternalModule(file)) return { ok: false, code: '', diagnostics: ['Les imports/exports ne sont pas pris en charge dans le projet mono-fichier de cette phase.'] };
    const result = ts.transpileModule(source, {
      fileName: 'main.ts',
      reportDiagnostics: true,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None, strict: true, isolatedModules: true, removeComments: false },
    });
    const diagnostics = (result.diagnostics ?? []).filter((item) => item.category === ts.DiagnosticCategory.Error)
      .map((item) => ts.flattenDiagnosticMessageText(item.messageText, '\n'));
    return { ok: diagnostics.length === 0, code: result.outputText, diagnostics };
  } catch (error) {
    return { ok: false, code: '', diagnostics: [error instanceof Error ? error.message : 'Échec de transpilation TypeScript.'] };
  }
}
