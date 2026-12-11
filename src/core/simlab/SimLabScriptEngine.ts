import { create, all } from 'mathjs';
import { fftReal } from './ControlSignalEngine.ts';
import { SimLabScriptRequestSchema, type SimLabScriptResult, type SimLabVariableSummary } from './simLabSchema.ts';

const math = create(all, { number: 'number' });
const SAFE_FUNCTIONS = new Set(['abs','acos','asin','atan','atan2','ceil','cos','cosh','exp','floor','log','log10','max','min','mod','pow','round','sign','sin','sinh','sqrt','tan','tanh','sum','mean','std','median','det','inv','transpose','size','trace','zeros','ones','eye','linspace','logspace','polyval','conv','fft','ifft','clamp','step','road']);
const compiledExpressions = new Map<string, { compiled: { evaluate: (scope?: Record<string, unknown>) => unknown }; identifiers: string[] }>();

function gaussianSolve(matrix: number[][], rhs: number[]) {
  const a = matrix.map((row, i) => [...row, rhs[i]]); const n = rhs.length;
  for (let col = 0; col < n; col++) {
    let pivot = col; for (let row = col + 1; row < n; row++) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    if (Math.abs(a[pivot][col]) < 1e-14) throw new Error('Matrice singulière.');
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const divisor = a[col][col]; for (let j = col; j <= n; j++) a[col][j] /= divisor;
    for (let row = 0; row < n; row++) if (row !== col) { const factor = a[row][col]; for (let j = col; j <= n; j++) a[row][j] -= factor * a[col][j]; }
  }
  return a.map((row) => row[n]);
}
function matrixOf(value: unknown): number[][] {
  const arr = Array.isArray(value) ? value : value && typeof value === 'object' && 'toArray' in value ? (value as { toArray: () => unknown }).toArray() : null;
  if (!Array.isArray(arr)) throw new Error('Une matrice réelle dense est attendue.');
  const rows = Array.isArray(arr[0]) ? arr as unknown[][] : [arr];
  return rows.map((row) => (row as unknown[]).map((v) => Number(v)));
}
function matrixDeterminant(value: unknown): number {
  const a = matrixOf(value).map((r) => [...r]); const n = a.length; if (!n || a.some((r) => r.length !== n)) throw new Error('det requiert une matrice carrée.');
  let det = 1;
  for (let col = 0; col < n; col++) { let pivot = col; for (let r = col + 1; r < n; r++) if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r; if (Math.abs(a[pivot][col]) < 1e-14) return 0; if (pivot !== col) { [a[col],a[pivot]]=[a[pivot],a[col]]; det=-det; } const d=a[col][col]; det*=d; for(let r=col+1;r<n;r++){const f=a[r][col]/d;for(let j=col+1;j<n;j++)a[r][j]-=f*a[col][j];} }
  return det;
}
function matrixInverse(value: unknown) { const a=matrixOf(value); const n=a.length; if (!n||a.some((r)=>r.length!==n)) throw new Error('inv requiert une matrice carrée.'); return Array.from({length:n},(_,j)=>gaussianSolve(a,Array.from({length:n},(_,i)=>i===j?1:0))).reduce<number[][]>((rows,col,j)=>{for(let i=0;i<n;i++) rows[i][j]=col[i]; return rows;},Array.from({length:n},()=>new Array(n).fill(0))); }
function safeFunctions(): Record<string, (...args: unknown[]) => unknown> {
  return {
    clamp: (v, lo, hi) => Math.max(Number(lo), Math.min(Number(hi), Number(v))),
    step: (t) => Number(t) >= 0 ? 1 : 0,
    road: (t) => Number(t) >= 0.5 ? 0.05 : 0,
    zeros: (...args) => { const dims = args.map(Number); if (dims.length < 1 || dims.length > 2 || dims.some((x) => !Number.isInteger(x) || x < 1 || x > 4096)) throw new Error('zeros accepte une taille 1D ou 2D bornée.'); return dims.length === 1 ? Array(dims[0]).fill(0) : Array.from({length:dims[0]},()=>Array(dims[1]).fill(0)); },
    ones: (...args) => { const dims = args.map(Number); if (dims.length < 1 || dims.length > 2 || dims.some((x) => !Number.isInteger(x) || x < 1 || x > 4096)) throw new Error('ones accepte une taille 1D ou 2D bornée.'); return dims.length === 1 ? Array(dims[0]).fill(1) : Array.from({length:dims[0]},()=>Array(dims[1]).fill(1)); },
    eye: (size) => { const n=Number(size); if(!Number.isInteger(n)||n<1||n>512) throw new Error('eye: taille 1..512.'); return Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>i===j?1:0)); },
    linspace: (a,b,count=100) => { const n=Math.max(1,Math.min(100000,Math.floor(Number(count)))); return Array.from({length:n},(_,i)=>n===1?Number(a):Number(a)+(Number(b)-Number(a))*i/(n-1)); },
    logspace: (a,b,count=50) => (safeFunctions().linspace(Number(a),Number(b),Number(count)) as number[]).map((x)=>10**x),
    det: matrixDeterminant, inv: matrixInverse,
    solve: (a,b) => gaussianSolve(matrixOf(a), Array.isArray(b)?b.map(Number):[Number(b)]),
    polyval: (coeffs,x) => (Array.isArray(coeffs)?coeffs as number[]:[Number(coeffs)]).reduce((y,k)=>y*Number(x)+Number(k),0),
    conv: (a,b) => {const x=Array.isArray(a)?a as number[]:[Number(a)], y=Array.isArray(b)?b as number[]:[Number(b)], z=Array(x.length+y.length-1).fill(0);for(let i=0;i<x.length;i++)for(let j=0;j<y.length;j++)z[i+j]+=Number(x[i])*Number(y[j]);return z;},
    fft: (input) => {const x=Array.isArray(input)?input as number[]:[Number(input)];return fftReal(Float64Array.from(x)).magnitude;},
    ifft: () => { throw new Error('ifft complexe n’est pas encore pris en charge par le moteur réel SI-SimLab.'); },
    eig: () => { throw new Error('eig non symétrique/complèxe n’est pas encore pris en charge; aucun résultat approximatif n’est renvoyé.'); },
    svd: () => { throw new Error('svd n’est pas encore pris en charge par le noyau SI-SimLab.'); },
    qr: () => { throw new Error('qr n’est pas encore pris en charge par le noyau SI-SimLab.'); },
    lu: () => { throw new Error('lu n’est pas encore pris en charge par le noyau SI-SimLab.'); },
  };
}

export function evaluateSafeExpression(expression: string, scope: Record<string, unknown>): unknown {
  const clean = expression.trim().replace(/\by\((\d+)\)/g, (_m, i: string) => `y${i}`).replace(/\bx\((\d+)\)/g, (_m, i: string) => `x${i}`).replace(/\by\[(\d+)\]/g, (_m, i: string) => `y${Number(i)+1}`).replace(/\bx\[(\d+)\]/g, (_m, i: string) => `x${Number(i)+1}`).replace(/\bnp\.(?:linalg\.)?/g,'').replace(/\bmath\./g,'').replace(/\bscipy\.signal\./g,'');
  if (!clean || clean.length > 1000 || /[^\p{L}\p{N}_+\-*/^().,:\[\]\s<>=!?]/u.test(clean)) throw new Error('Expression refusée : caractères hors du sous-ensemble numérique autorisé.');
  let cached = compiledExpressions.get(clean);
  if (!cached) {
    const identifiers = clean.match(/[\p{L}_][\p{L}\p{N}_]*/gu) ?? [];
    cached = { compiled: math.compile(clean), identifiers };
    if (compiledExpressions.size >= 512) compiledExpressions.clear();
    compiledExpressions.set(clean, cached);
  }
  const available = new Set([...Object.keys(scope), ...SAFE_FUNCTIONS, 'pi','e','true','false']);
  for (const name of cached.identifiers) if (!available.has(name)) throw new Error(`Symbole « ${name} » non autorisé ou non défini.`);
  const fullScope = { ...safeFunctions(), ...scope, pi: Math.PI, e: Math.E };
  try { return cached.compiled.evaluate(fullScope); }
  catch (error) { throw new Error(error instanceof Error ? error.message : 'Expression mathématique invalide.'); }
}

function numericArray(value: unknown): number[] {
  if (Array.isArray(value)) return value.flat(Infinity).map(Number);
  if (value && typeof value === 'object' && 'toArray' in value) return numericArray((value as {toArray:()=>unknown}).toArray());
  return [Number(value)];
}
function variableSummary(name: string, value: unknown): SimLabVariableSummary | null {
  if (typeof value === 'number' && Number.isFinite(value)) { const values=Float64Array.of(value);return {name,rows:1,columns:1,dtype:'float64',min:value,max:value,rms:Math.abs(value),unit:'',values}; }
  if (!Array.isArray(value) && !ArrayBuffer.isView(value) && !(value && typeof value === 'object' && 'toArray' in value)) return null;
  const raw = value && typeof value === 'object' && 'toArray' in value ? (value as {toArray:()=>unknown}).toArray() : value;
  const isVector = (item: unknown) => Array.isArray(item) || ArrayBuffer.isView(item);
  const rows = Array.isArray(raw) && isVector(raw[0]) ? raw.map((row) => Array.from(row as ArrayLike<unknown>)) : [Array.isArray(raw) || ArrayBuffer.isView(raw) ? Array.from(raw as ArrayLike<unknown>) : [raw]];
  if (rows.length*rows[0].length > 100000) throw new Error(`Variable ${name} dépasse la limite de 100000 éléments.`);
  const values=Float64Array.from(rows.flat().map(Number)); if([...values].some((x)=>!Number.isFinite(x))) throw new Error(`Variable ${name} contient NaN/Inf.`);
  const min=Math.min(...values),max=Math.max(...values),rms=Math.sqrt([...values].reduce((sum,v)=>sum+v*v,0)/Math.max(1,values.length));
  return {name,rows:rows.length,columns:rows[0]?.length??0,dtype:'float64',min,max,rms,unit:'',values};
}
function splitTopLevel(source: string, separators: string[]) { const result:string[]=[];let start=0,depth=0;for(let i=0;i<source.length;i++){if('(['.includes(source[i]))depth++;else if(')]'.includes(source[i]))depth--;else if(depth===0&&separators.includes(source[i])){result.push(source.slice(start,i).trim());start=i+1;}}result.push(source.slice(start).trim());return result.filter(Boolean); }

interface ParsedOde { stateNames: string[]; initial: number[]; start: number; end: number; derivatives: string[]; }
function parseOdeStatement(line: string, scope: Record<string, unknown>): ParsedOde | null {
  const matlab = line.match(/^\[\s*t\s*,\s*(\w+)\s*\]\s*=\s*ode45\s*\(\s*@\(\s*t\s*,\s*(\w+)\s*\)\s*\[([\s\S]+)\]\s*,\s*\[([^\]]+)\]\s*,\s*\[([^\]]+)\]\s*\)$/i);
  if (matlab) {
    if (matlab[1] !== matlab[2]) throw new Error('Le nom du vecteur d’état doit correspondre dans ode45.');
    const toMatlabVector=(value:string)=>`[${value.trim().replace(/\s+(?=[+-]?(?:\d|[A-Za-z_]))/g,',')}]`;
    const span=numericArray(evaluateSafeExpression(toMatlabVector(matlab[4]),scope)); const initial=numericArray(evaluateSafeExpression(toMatlabVector(matlab[5]),scope));
    return {stateNames:initial.map((_v,i)=>`y${i+1}`),initial,start:span[0],end:span[1],derivatives:splitTopLevel(matlab[3],[';',','])};
  }
  const python = line.match(/^(?:\w+\s*=\s*)?scipy\.integrate\.solve_ivp\s*\(\s*lambda\s+t\s*,\s*(\w+)\s*:\s*\[([\s\S]+?)\]\s*,\s*\(\s*([^,]+)\s*,\s*([^)]+)\)\s*,\s*\[([^\]]+)\]/i);
  if (python) {
    const span=[evaluateSafeExpression(python[3],scope),evaluateSafeExpression(python[4],scope)].map(Number);const initial=numericArray(evaluateSafeExpression(`[${python[5]}]`,scope));
    return {stateNames:initial.map((_v,i)=>`y${i+1}`),initial,start:span[0],end:span[1],derivatives:splitTopLevel(python[2],[','])};
  }
  return null;
}

async function rk45Integrate(runId: string, derivatives: string[], initial: number[], start: number, end: number, step: number, params: Record<string, unknown>, isCancelled: (runId: string) => boolean) {
  const sampleCount=Math.max(2,Math.min(10001,Math.ceil((end-start)/step)+1));const time=new Float64Array(sampleCount);const states=initial.map(()=>new Float64Array(sampleCount));
  const f=(t:number,y:number[])=>{const scope:Record<string,unknown>={...params,t,y,x:y};y.forEach((v,i)=>{scope[`y${i+1}`]=v;scope[`x${i+1}`]=v;});return derivatives.map((expr)=>Number(evaluateSafeExpression(expr,scope)));};
  let y=[...initial],t=start,h=Math.min(step,(end-start)/20||step),accepted=0,rejected=0,iterations=0;const absTol=1e-8,relTol=1e-6;
  time[0]=start;y.forEach((v,i)=>states[i][0]=v);
  for(let sample=1;sample<sampleCount;sample++){
    const target=start+(end-start)*sample/(sampleCount-1);
    while(t<target-1e-13){if(isCancelled(runId))throw new Error('Simulation arrêtée.');h=Math.min(h,target-t);const k1=f(t,y), combine=(base:number[],ks:number[][],weights:number[],stepSize:number)=>base.map((v,i)=>v+stepSize*weights.reduce((s,w,j)=>s+w*(ks[j]?.[i]??0),0));
      const k2=f(t+h/5,combine(y,[k1],[1/5],h));const k3=f(t+3*h/10,combine(y,[k1,k2],[3/40,9/40],h));const k4=f(t+4*h/5,combine(y,[k1,k2,k3],[44/45,-56/15,32/9],h));const k5=f(t+8*h/9,combine(y,[k1,k2,k3,k4],[19372/6561,-25360/2187,64448/6561,-212/729],h));const k6=f(t+h,combine(y,[k1,k2,k3,k4,k5],[9017/3168,-355/33,46732/5247,49/176,-5103/18656],h));const y5=combine(y,[k1,k2,k3,k4,k5,k6],[35/384,0,500/1113,125/192,-2187/6784,11/84],h);const k7=f(t+h,y5);const y4=combine(y,[k1,k2,k3,k4,k5,k6,k7],[5179/57600,0,7571/16695,393/640,-92097/339200,187/2100,1/40],h);const err=Math.sqrt(y.reduce((s,_v,i)=>{const scale=absTol+relTol*Math.max(Math.abs(y[i]),Math.abs(y5[i]));return s+((y5[i]-y4[i])/scale)**2;},0)/y.length);
      if(err<=1||h<=1e-10){y=y5;t+=h;accepted++;}else rejected++;
      h*=Math.max(0.15,Math.min(5,0.9*(Math.max(err,1e-12)**-0.2)));if(accepted+rejected>2_000_000)throw new Error('Limite de pas du solveur RK45 atteinte.');if(++iterations%256===0)await new Promise<void>((resolve)=>setTimeout(resolve,0));
    } time[sample]=target;y.forEach((v,i)=>states[i][sample]=v);
  }
  return {time,states,acceptedSteps:accepted,rejectedSteps:rejected};
}

function stripComments(source:string){return source.split(/\r?\n/).map((line)=>line.replace(/[%#].*$/,'').trim()).filter(Boolean).join('\n');}
function splitStatements(source:string){const out:string[]=[];let current='',depth=0;for(const char of source){if(char==='('||char==='[')depth++;if(char===')'||char===']')depth--;if((char==='\n'||char===';')&&depth===0){if(current.trim())out.push(current.trim());current='';}else current+=char;}if(current.trim())out.push(current.trim());return out;}

export async function executeSimLabScript(input: unknown, isCancelled: (runId: string) => boolean = () => false): Promise<SimLabScriptResult> {
  const request=SimLabScriptRequestSchema.parse(input);const started=performance.now();const source=stripComments(request.source.replace(/\bnp\.linalg\./g,'').replace(/\bnp\.fft\./g,'').replace(/\bnp\./g,''));
  const scope:Record<string,unknown>={...request.parameters};const warnings:string[]=[];let ode:ParsedOde|null=null;
  for(const statement of splitStatements(source)){
    const candidate=parseOdeStatement(statement,scope);if(candidate){ode=candidate;continue;}
    if(/^(?:t|y)\s*=\s*result\.(?:t|y)$/i.test(statement))continue;
    if(/\b(?:plot|subplot|disp|print|title|xlabel|ylabel|grid|figure)\s*\(/.test(statement))continue;
    const assignment=statement.match(/^(?:\[([^\]]+)\]|([A-Za-z_]\w*))\s*=\s*(.+)$/);
    if(!assignment){warnings.push(`Instruction ignorée (non prise en charge): ${statement.slice(0,100)}`);continue;}
    const names=(assignment[1]?assignment[1].split(','):[assignment[2]]).map((name)=>name.trim());if(names.length===1&&Object.hasOwn(request.parameters,names[0]))continue;const value=evaluateSafeExpression(assignment[3],scope);
    if(names.length===1)scope[names[0]]=value;else if(Array.isArray(value)&&value.length===names.length)names.forEach((name,i)=>scope[name]=value[i]);else throw new Error('Affectation multiple de dimensions incompatibles.');
  }
  let time:Float64Array|undefined,states:Float64Array[]|undefined,stateNames:string[]|undefined;const series:SimLabScriptResult['series']=[];
  if(ode){if(ode.derivatives.length!==ode.initial.length)throw new Error('ode45: nombre de dérivées différent de la taille de y0.');if(!(ode.end>ode.start))throw new Error('ode45: l’intervalle de temps doit être croissant.');const solved=await rk45Integrate(request.runId,ode.derivatives,ode.initial,ode.start,ode.end,request.sampleStep,scope,isCancelled);time=solved.time;states=solved.states;stateNames=ode.stateNames;states.forEach((values,index)=>series.push({time:time!,values,label:`y${index+1}`,unit:''}));scope.t=time;scope.y=states;}
  const variables=Object.entries(scope).flatMap(([name,value])=>{if(typeof value==='function')return[];const result=variableSummary(name,value);return result?[result]:[];}).slice(0,100);
  if(!series.length)for(const variable of variables){if(variable.values.length>2)series.push({time:Float64Array.from({length:variable.values.length},(_,i)=>i),values:Float64Array.from(variable.values),label:variable.name,unit:''});}
  return {runId:request.runId,language:request.language,variables,time,states,stateNames,series,warnings,durationMs:Math.max(0,performance.now()-started),executedInWorker:true};
}
