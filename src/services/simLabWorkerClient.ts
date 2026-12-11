import * as Comlink from 'comlink';
import type { SimLabComputeWorkerApi } from '../workers/SimLabComputeWorker';
import type { SimLabRunResult, SimLabScriptResult } from '../core/simlab/simLabSchema';

let worker:Worker|null=null;
let remote:Comlink.Remote<SimLabComputeWorkerApi>|null=null;
export interface SimLabWorkerStatus { state:'idle'|'ready'|'error'; message:string; }
let status:SimLabWorkerStatus={state:'idle',message:'Worker SI-SimLab non initialisé.'};
const listeners=new Set<(status:SimLabWorkerStatus)=>void>();
function setStatus(next:SimLabWorkerStatus){status=next;listeners.forEach((listener)=>listener(next));}
export function subscribeSimLabWorker(listener:(status:SimLabWorkerStatus)=>void){listeners.add(listener);listener(status);return()=>listeners.delete(listener);}
export function getSimLabWorkerStatus(){return status;}
function proxy(){
  if(remote)return remote;
  if(typeof window==='undefined'||typeof Worker==='undefined'){setStatus({state:'error',message:'Dedicated Web Worker indisponible; aucun calcul thread principal de repli ne sera exécuté.'});throw new Error(status.message);}
  try{worker=new Worker(new URL('../workers/SimLabComputeWorker.ts',import.meta.url),{type:'module',name:'si-simlab-compute'});remote=Comlink.wrap<SimLabComputeWorkerApi>(worker);setStatus({state:'ready',message:'Comlink worker prêt · Float64Array transféré sans copie.'});return remote;}
  catch(error){setStatus({state:'error',message:error instanceof Error?error.message:'Initialisation du Worker impossible.'});throw error;}
}
export async function initSimLabWorker(){return proxy().ping();}
export async function runSimLabWorkerModel(input:Parameters<SimLabComputeWorkerApi['runModel']>[0]):Promise<SimLabRunResult>{return proxy().runModel(input);}
export async function runSimLabWorkerScript(input:Parameters<SimLabComputeWorkerApi['runScript']>[0]):Promise<SimLabScriptResult>{return proxy().runScript(input);}
export async function runSimLabWorkerBlocks(input:Parameters<SimLabComputeWorkerApi['runBlocks']>[0]){return proxy().runBlocks(input);}
export async function stopSimLabWorkerRun(runId:string){if(remote)await remote.stop(runId);}
export function disposeSimLabWorker(){worker?.terminate();worker=null;remote=null;setStatus({state:'idle',message:'Worker SI-SimLab arrêté.'});}
