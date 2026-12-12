import * as Comlink from 'comlink';
import { runBlockChain, runSimLabModel } from '../core/simlab/SimLabComputeEngine';
import { executeSimLabScript } from '../core/simlab/SimLabScriptEngine';
import type { SimLabBlockRunRequestSchema, SimLabRunRequestSchema, SimLabScriptRequestSchema } from '../core/simlab/simLabSchema';
import type { z } from 'zod';

export interface SimLabComputeWorkerApi {
  ping(): { ready: true; engine: string };
  runModel(request: z.input<typeof SimLabRunRequestSchema>): ReturnType<typeof runSimLabModel>;
  runScript(request: z.input<typeof SimLabScriptRequestSchema>): ReturnType<typeof executeSimLabScript>;
  runBlocks(request: z.input<typeof SimLabBlockRunRequestSchema>): ReturnType<typeof runBlockChain>;
  stop(runId: string): void;
}
const cancelledRuns = new Set<string>();
const transferTypedBuffers = <T extends object>(value:T):T => {
  const buffers=new Set<ArrayBuffer>();
  const collect=(candidate:unknown)=>{if(candidate instanceof Float32Array||candidate instanceof Float64Array){if(candidate.buffer instanceof ArrayBuffer)buffers.add(candidate.buffer);}else if(Array.isArray(candidate))candidate.forEach(collect);else if(candidate&&typeof candidate==='object')Object.values(candidate as Record<string,unknown>).forEach(collect);};
  collect(value);
  return Comlink.transfer(value,[...buffers]);
};
const api:SimLabComputeWorkerApi={
  ping:()=>({ready:true,engine:'SI-SimLab Comlink · Float64 · RK45/BDF2/ADI-CN'}),
  async runModel(request){cancelledRuns.delete(request.runId);try{return transferTypedBuffers(await runSimLabModel(request,(runId)=>cancelledRuns.has(runId)));}finally{cancelledRuns.delete(request.runId);}},
  async runScript(request){cancelledRuns.delete(request.runId);try{return transferTypedBuffers(await executeSimLabScript(request,(runId)=>cancelledRuns.has(runId)));}finally{cancelledRuns.delete(request.runId);}},
  runBlocks(request){return transferTypedBuffers(runBlockChain(request));},
  stop(runId){cancelledRuns.add(runId);},
};
if(typeof self!=='undefined'&&typeof(self as unknown as {document?:unknown}).document==='undefined'&&typeof postMessage==='function')Comlink.expose(api);
