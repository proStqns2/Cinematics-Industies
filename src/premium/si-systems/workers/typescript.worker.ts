import { compileSingleTypeScriptFile } from '../runtimes/browser/TypeScriptCompiler.ts';

type InputMessage = { id: string; source: string };
self.addEventListener('message', (event: MessageEvent<InputMessage>) => {
  const result = compileSingleTypeScriptFile(event.data.source);
  self.postMessage({ id: event.data.id, ...result });
});
