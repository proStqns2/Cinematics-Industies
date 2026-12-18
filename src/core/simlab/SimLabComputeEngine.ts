import { getSimLabModel } from './SimLabModels.ts';
import { evaluateSafeExpression } from './SimLabScriptEngine.ts';
import { frequencyResponse, routhHurwitz, stepResponseMetrics } from './ControlSignalEngine.ts';
import { SimLabBlockRunRequestSchema, SimLabRunRequestSchema, type SimLabBlock, type SimLabRunResult, type SimLabSeries } from './simLabSchema.ts';

export type SimLabCancelCheck = (runId: string) => boolean;
const yieldToWorker = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
function scopeAt(t:number,y:number[],params:Record<string,number>):Record<string,unknown>{const scope:Record<string,unknown>={...params,t,y,x:y};y.forEach((v,i)=>{scope[`y${i+1}`]=v;scope[`x${i+1}`]=v;});return scope;}
function evaluateRhs(expressions:string[],t:number,y:number[],params:Record<string,number>){return expressions.map((expression)=>Number(evaluateSafeExpression(expression,scopeAt(t,y,params))));}
function gaussian(matrix:number[][],rhs:number[]){const n=rhs.length;const a=matrix.map((row,i)=>[...row,rhs[i]]);for(let col=0;col<n;col++){let pivot=col;for(let r=col+1;r<n;r++)if(Math.abs(a[r][col])>Math.abs(a[pivot][col]))pivot=r;if(Math.abs(a[pivot][col])<1e-14)throw new Error('Jacobien singulier pendant la résolution BDF.');[a[col],a[pivot]]=[a[pivot],a[col]];const d=a[col][col];for(let j=col;j<=n;j++)a[col][j]/=d;for(let r=0;r<n;r++)if(r!==col){const f=a[r][col];for(let j=col;j<=n;j++)a[r][j]-=f*a[col][j];}}return a.map((row)=>row[n]);}
function implicitStep(expressions:string[],t:number,y:number[],h:number,params:Record<string,number>,previous?:number[]){
  const f0=evaluateRhs(expressions,t,y,params);let guess=y.map((v,i)=>v+h*f0[i]);const order2=Boolean(previous);
  for(let iteration=0;iteration<14;iteration++){
    const f=evaluateRhs(expressions,t+h,guess,params);
    const residual=guess.map((v,i)=>order2?v-(4/3)*y[i]+(1/3)*previous![i]-(2/3)*h*f[i]:v-y[i]-0.5*h*(f0[i]+f[i]));
    const error=Math.max(...residual.map(Math.abs));if(error<1e-9)return guess;
    const jac=guess.map((_v,j)=>{const perturbed=[...guess];const eps=1e-7*Math.max(1,Math.abs(guess[j]));perturbed[j]+=eps;const fp=evaluateRhs(expressions,t+h,perturbed,params);return fp.map((v,i)=>{const df=(v-f[i])/eps;return (i===j?1:0)-(order2?2/3:0.5)*h*df;});});
    const matrix=Array.from({length:guess.length},(_,i)=>Array.from({length:guess.length},(_,j)=>jac[j][i]));const correction=gaussian(matrix,residual.map((v)=>-v));guess=guess.map((v,i)=>v+correction[i]);
  }
  throw new Error('BDF2 Newton n’a pas convergé à ce pas; réduisez Δt ou choisissez RK45.');
}

async function runOde(runId:string,expressions:string[],initial:number[],duration:number,sampleStep:number,solver:'rk45'|'bdf2',params:Record<string,number>,isCancelled:SimLabCancelCheck){
  const count=Math.max(2,Math.min(10001,Math.ceil(duration/sampleStep)+1));const time=new Float64Array(count);const states=initial.map(()=>new Float64Array(count));let y=[...initial],t=0,accepted=0,rejected=0;
  time[0]=0;y.forEach((v,i)=>states[i][0]=v);
  if(solver==='rk45'){
    let h=Math.min(sampleStep,duration/20);
    for(let sample=1;sample<count;sample++){
      const target=duration*sample/(count-1);
      while(t<target-1e-13){if(isCancelled(runId))throw new Error('Simulation arrêtée.');h=Math.min(h,target-t);const combine=(ks:number[][],weights:number[])=>y.map((v,i)=>v+h*weights.reduce((sum,w,j)=>sum+w*(ks[j]?.[i]??0),0));const k1=evaluateRhs(expressions,t,y,params);const k2=evaluateRhs(expressions,t+h/5,combine([k1],[1/5]),params);const k3=evaluateRhs(expressions,t+3*h/10,combine([k1,k2],[3/40,9/40]),params);const k4=evaluateRhs(expressions,t+4*h/5,combine([k1,k2,k3],[44/45,-56/15,32/9]),params);const k5=evaluateRhs(expressions,t+8*h/9,combine([k1,k2,k3,k4],[19372/6561,-25360/2187,64448/6561,-212/729]),params);const k6=evaluateRhs(expressions,t+h,combine([k1,k2,k3,k4,k5],[9017/3168,-355/33,46732/5247,49/176,-5103/18656]),params);const y5=combine([k1,k2,k3,k4,k5,k6],[35/384,0,500/1113,125/192,-2187/6784,11/84]);const k7=evaluateRhs(expressions,t+h,y5,params);const y4=y.map((v,i)=>v+h*(5179/57600*k1[i]+7571/16695*k3[i]+393/640*k4[i]-92097/339200*k5[i]+187/2100*k6[i]+1/40*k7[i]));const error=Math.sqrt(y.reduce((sum,v,i)=>{const tol=1e-8+1e-6*Math.max(Math.abs(v),Math.abs(y5[i]));return sum+((y5[i]-y4[i])/tol)**2;},0)/y.length);if(error<=1||h<1e-10){y=y5;t+=h;accepted++;}else rejected++;h*=Math.max(0.15,Math.min(5,0.9*Math.max(error,1e-12)**-0.2));if(accepted+rejected>1_000_000)throw new Error('Limite du solveur RK45 dépassée.');if((accepted+rejected)%256===0)await yieldToWorker();}
      time[sample]=target;y.forEach((v,i)=>states[i][sample]=v);
    }
  } else {
    const h=duration/(count-1);let prev:number[]|undefined;
    for(let sample=1;sample<count;sample++){if(isCancelled(runId))throw new Error('Simulation arrêtée.');const next=implicitStep(expressions,t,y,h,params,prev);prev=y;y=next;t=duration*sample/(count-1);time[sample]=t;y.forEach((v,i)=>states[i][sample]=v);accepted++;if(sample%48===0)await yieldToWorker();}
  }
  return {time,states,acceptedSteps:accepted,rejectedSteps:rejected};
}

function solveTriDiagonal(lower:number[],diagonal:number[],upper:number[],rhs:number[]){const n=rhs.length;const c=upper.slice(),d=rhs.slice(),b=diagonal.slice();for(let i=1;i<n;i++){const m=lower[i-1]/b[i-1];b[i]-=m*c[i-1];d[i]-=m*d[i-1];}const x=new Array(n);x[n-1]=d[n-1]/b[n-1];for(let i=n-2;i>=0;i--)x[i]=(d[i]-c[i]*x[i+1])/b[i];return x;}
async function runHeat2d(runId:string,duration:number,sampleStep:number,alpha:number,hotTemp:number,ambient:number,source:number,isCancelled:SimLabCancelCheck){
  const nx=32,ny=24,dx=1/(nx-1),dy=1/(ny-1),steps=Math.max(1,Math.min(3000,Math.ceil(duration/Math.min(sampleStep,0.04))));const dt=duration/steps,rx=alpha*dt/(dx*dx),ry=alpha*dt/(dy*dy);let field=Float64Array.from({length:nx*ny},()=>ambient);const at=(i:number,j:number)=>j*nx+i;
  for(let j=0;j<ny;j++)field[at(0,j)]=hotTemp;
  const time=new Float64Array(steps+1);const center=new Float64Array(steps+1);center[0]=ambient;const interiorX=nx-2,interiorY=ny-2;
  const lx=new Array(Math.max(0,interiorX-1)).fill(-rx/2),ux=lx.slice(),bx=new Array(interiorX).fill(1+rx);const ly=new Array(Math.max(0,interiorY-1)).fill(-ry/2),uy=ly.slice(),by=new Array(interiorY).fill(1+ry);
  for(let step=1;step<=steps;step++){
    if(isCancelled(runId))throw new Error('Simulation arrêtée.');const star=new Float64Array(field.length);for(let i=0;i<nx;i++){star[at(i,0)]=ambient;star[at(i,ny-1)]=ambient;}for(let j=0;j<ny;j++){star[at(0,j)]=hotTemp;star[at(nx-1,j)]=ambient;}
    for(let j=1;j<ny-1;j++){const rhs=new Array(interiorX);for(let i=1;i<nx-1;i++){const val=field[at(i,j)]+ry/2*(field[at(i,j-1)]-2*field[at(i,j)]+field[at(i,j+1)])+source*dt/2;rhs[i-1]=val;}rhs[0]+=rx/2*field[at(0,j)];rhs[rhs.length-1]+=rx/2*field[at(nx-1,j)];const line=solveTriDiagonal(lx,bx,ux,rhs);line.forEach((v,i)=>star[at(i+1,j)]=v);star[at(0,j)]=hotTemp;star[at(nx-1,j)]=ambient;}
    const next=new Float64Array(field.length);for(let i=1;i<nx-1;i++){const rhs=new Array(interiorY);for(let j=1;j<ny-1;j++)rhs[j-1]=star[at(i,j)]+rx/2*(star[at(i-1,j)]-2*star[at(i,j)]+star[at(i+1,j)])+source*dt/2;const line=solveTriDiagonal(ly,by,uy,rhs);line.forEach((v,j)=>next[at(i,j+1)]=v);next[at(i,0)]=ambient;next[at(i,ny-1)]=ambient;}for(let j=0;j<ny;j++){next[at(0,j)]=hotTemp;next[at(nx-1,j)]=ambient;}for(let i=0;i<nx;i++){next[at(i,0)]=ambient;next[at(i,ny-1)]=ambient;}for(let j=0;j<ny;j++)next[at(0,j)]=hotTemp;
    field=next;time[step]=step*dt;center[step]=field[at(Math.floor(nx/2),Math.floor(ny/2))];if(step%32===0)await yieldToWorker();
  }
  return {time,states:[center],field:Float32Array.from(field),fieldWidth:nx,fieldHeight:ny,acceptedSteps:steps,rejectedSteps:0};
}

function blockInput(block:SimLabBlock,t:number){if(block.type==='step')return t>=0?block.value:0;if(block.type==='ramp')return Math.max(0,t)*block.value;if(block.type==='sine')return block.value*Math.sin(block.upper*t);return 0;}

type SimLabGraphRequest = {runId:string;blocks:SimLabBlock[];wires:{id:string;source:string;target:string}[];duration:number;sampleStep:number};
function runBlockGraph(request:SimLabGraphRequest):{runId:string;time:Float64Array;values:Float64Array;blockValues:Float64Array[];labels:string[];executedInWorker:true}{
  const byId=new Map(request.blocks.map((block)=>[block.id,block]));
  if(byId.size!==request.blocks.length)throw new Error('Le diagramme contient des identifiants de blocs dupliqués.');
  const incoming=new Map(request.blocks.map((block)=>[block.id,[] as string[]]));
  const outgoing=new Map(request.blocks.map((block)=>[block.id,[] as string[]]));
  const seen=new Set<string>();
  for(const wire of request.wires){
    if(!byId.has(wire.source)||!byId.has(wire.target))throw new Error(`Fil ${wire.id}: bloc source ou cible introuvable.`);
    if(wire.source===wire.target)throw new Error(`Fil ${wire.id}: un bloc ne peut pas se connecter à lui-même.`);
    const key=`${wire.source}→${wire.target}`;if(seen.has(key))throw new Error(`Connexion dupliquée: ${key}.`);seen.add(key);
    incoming.get(wire.target)!.push(wire.source);outgoing.get(wire.source)!.push(wire.target);
  }
  const degree=new Map([...incoming].map(([id,from])=>[id,from.length]));
  const ready=request.blocks.filter((block)=>degree.get(block.id)===0).map((block)=>block.id);const order:string[]=[];
  while(ready.length){const id=ready.shift()!;order.push(id);for(const next of outgoing.get(id)!){const nextDegree=degree.get(next)!-1;degree.set(next,nextDegree);if(nextDegree===0)ready.push(next);}}
  if(order.length!==request.blocks.length)throw new Error('Boucle algébrique détectée : le calcul des graphes cycliques n’est pas disponible dans ce sous-ensemble.');
  for(const block of request.blocks){const count=incoming.get(block.id)!.length;const source=['step','ramp','sine'].includes(block.type);if(source&&count)throw new Error(`Le bloc source ${block.label||block.id} ne peut pas recevoir de fil.`);if(!source&&(block.type==='sum'||block.type==='product')&&count<1)throw new Error(`Le bloc ${block.label||block.id} requiert au moins une entrée.`);if(!source&&block.type!=='sum'&&block.type!=='product'&&count!==1)throw new Error(`Le bloc ${block.label||block.id} requiert exactement une entrée (reçu ${count}).`);}
  const n=Math.max(2,Math.min(10001,Math.ceil(request.duration/request.sampleStep)+1));const time=Float64Array.from({length:n},(_,i)=>request.duration*i/(n-1));const valuesById=new Map(request.blocks.map((block)=>[block.id,new Float64Array(n)]));
  for(const id of order){const block=byId.get(id)!;const sources=incoming.get(id)!;const output=valuesById.get(id)!;const upstream=sources.map((source)=>valuesById.get(source)!);const dt=request.duration/(n-1);let integral=0;
    for(let i=0;i<n;i++){const t=time[i];let value:number;
      if(block.type==='step'||block.type==='ramp'||block.type==='sine')value=blockInput(block,t);
      else if(block.type==='sum')value=upstream.reduce((sum,signal)=>sum+signal[i],0);
      else if(block.type==='product')value=upstream.reduce((product,signal)=>product*signal[i],1);
      else {const input=upstream[0][i],previous=i?upstream[0][i-1]:input;switch(block.type){case 'gain':value=block.value*input;break;case 'integrator':integral+=i?dt*(previous+input)/2:0;value=integral;break;case 'derivative':value=i?(input-previous)/dt:0;break;case 'saturation':value=Math.max(block.lower,Math.min(block.upper,input));break;case 'dead-zone':value=Math.abs(input)<=Math.abs(block.value)?0:Math.sign(input)*(Math.abs(input)-Math.abs(block.value));break;case 'transfer-function':if(block.denominator.length!==2||block.numerator.length!==1||Math.abs(block.denominator[0])<1e-14||Math.abs(block.denominator[1])<1e-14)throw new Error('Block transfer-function MVP: utiliser un premier ordre a₁p+a₀ avec numérateur constant b₀ non nul.');else {const pole=-block.denominator[1]/block.denominator[0],gain=block.numerator[0]/block.denominator[1],decay=Math.exp(pole*dt);value=i?decay*output[i-1]+gain*(1-decay)*input:0;}break;case 'scope':value=input;break;default:throw new Error(`Type de bloc ${block.type} non pris en charge dans le graphe.`);}}
      if(!Number.isFinite(value))throw new Error(`Le bloc ${block.label||block.id} a produit une valeur non finie au temps ${t}.`);output[i]=value;
    }
  }
  const sinkIds=request.blocks.filter((block)=>outgoing.get(block.id)!.length===0).map((block)=>block.id);const blockValues=sinkIds.map((id)=>valuesById.get(id)!);const labels=sinkIds.map((id)=>byId.get(id)!.label||id);
  return {runId:request.runId,time,values:blockValues.at(-1)!,blockValues,labels,executedInWorker:true};
}
export function runBlockChain(input:unknown):{runId:string;time:Float64Array;values:Float64Array;blockValues:Float64Array[];labels:string[];executedInWorker:true}{
  const request=SimLabBlockRunRequestSchema.parse(input);if(request.wires!==undefined)return runBlockGraph({...request,wires:request.wires});const n=Math.max(2,Math.min(10001,Math.ceil(request.duration/request.sampleStep)+1));const time=Float64Array.from({length:n},(_,i)=>request.duration*i/(n-1));const blockValues:Float64Array[]=[];const labels:string[]=[];let signal=Float64Array.from(time,(_t,i)=>blockInput(request.blocks[0],time[i]));blockValues.push(Float64Array.from(signal));labels.push(request.blocks[0].label||request.blocks[0].type);
  for(const block of request.blocks.slice(1)){const out=new Float64Array(n);const dt=request.duration/(n-1);for(let i=0;i<n;i++){const t=time[i],inputValue=signal[i],prev=signal[Math.max(0,i-1)];switch(block.type){case 'gain':out[i]=block.value*inputValue;break;case 'integrator':out[i]=i?out[i-1]+dt*(prev+inputValue)/2:0;break;case 'derivative':out[i]=i?(inputValue-prev)/dt:0;break;case 'saturation':out[i]=Math.max(block.lower,Math.min(block.upper,inputValue));break;case 'dead-zone':out[i]=Math.abs(inputValue)<=Math.abs(block.value)?0:Math.sign(inputValue)*(Math.abs(inputValue)-Math.abs(block.value));break;case 'transfer-function':if(block.denominator.length!==2||block.numerator.length!==1||Math.abs(block.denominator[0])<1e-14)throw new Error('Block transfer-function MVP: utiliser un premier ordre a₁p+a₀ avec numérateur constant b₀.');else {const pole=-block.denominator[1]/block.denominator[0],gain=block.numerator[0]/block.denominator[1];const decay=Math.exp(pole*dt);out[i]=i?decay*out[i-1]+gain*(1-decay)*inputValue:0;}break;case 'scope':out[i]=inputValue;break;case 'step':case 'ramp':case 'sine':out[i]=blockInput(block,t);break;}}
    signal=out;blockValues.push(out);labels.push(block.label||block.type);}
  return {runId:request.runId,time,values:signal,blockValues,labels,executedInWorker:true};
}

function marginMetrics(bode:{omega:Float64Array;gainDb:Float64Array;phaseDeg:Float64Array}){let gainCrossover=-1,phaseCrossover=-1;for(let i=1;i<bode.omega.length;i++){if(gainCrossover<0&&(bode.gainDb[i-1]>=0)!==(bode.gainDb[i]>=0)){const f=bode.gainDb[i-1]/(bode.gainDb[i-1]-bode.gainDb[i]);gainCrossover=bode.omega[i-1]+f*(bode.omega[i]-bode.omega[i-1]);}if(phaseCrossover<0&&(bode.phaseDeg[i-1]>-180)!==(bode.phaseDeg[i]>-180)){const f=(-180-bode.phaseDeg[i-1])/(bode.phaseDeg[i]-bode.phaseDeg[i-1]);phaseCrossover=bode.omega[i-1]+f*(bode.omega[i]-bode.omega[i-1]);}}const interpolate=(w:number,arr:Float64Array)=>{if(w<0)return null;let i=1;while(i<arr.length&&bode.omega[i]<w)i++;if(i===arr.length)return arr[i-1];const f=(Math.log(w)-Math.log(bode.omega[i-1]))/(Math.log(bode.omega[i])-Math.log(bode.omega[i-1]));return arr[i-1]+f*(arr[i]-arr[i-1]);};return [{label:'Marge de phase',value:gainCrossover<0?NaN:180+(interpolate(gainCrossover,bode.phaseDeg)??0),unit:'°'},{label:'Pulsation ω0dB',value:gainCrossover,unit:'rad/s'},{label:'Marge de gain',value:phaseCrossover<0?NaN:-(interpolate(phaseCrossover,bode.gainDb)??0),unit:'dB'},{label:'Pulsation ω−180°',value:phaseCrossover,unit:'rad/s'}].filter((metric)=>Number.isFinite(metric.value));}

export async function runSimLabModel(input:unknown,isCancelled:SimLabCancelCheck=()=>false):Promise<SimLabRunResult>{
  const request=SimLabRunRequestSchema.parse(input);const started=performance.now();const model=getSimLabModel(request.modelId);const parameters=Object.fromEntries(model.parameters.map((spec)=>[spec.key,request.parameters[spec.key]??spec.value]));const duration=request.duration;const sampleStep=request.sampleStep;if(request.modelId==='heat-plate-2d'&&request.solver!=='crank-nicolson')throw new Error('Le modèle EDP 2D requiert le solveur Crank–Nicolson ADI.');if(request.modelId!=='heat-plate-2d'&&request.solver==='crank-nicolson')throw new Error('Crank–Nicolson est réservé à l’EDP thermique; choisissez RK45 ou BDF2 pour cette ODE.');
  const solved: { time: Float64Array; states: Float64Array[]; acceptedSteps: number; rejectedSteps: number; field?: Float32Array; fieldWidth?: number; fieldHeight?: number } = request.modelId==='heat-plate-2d'?await runHeat2d(request.runId,duration,sampleStep,parameters.alpha,parameters.hotTemp,parameters.ambient,parameters.source,isCancelled):await runOde(request.runId,model.derivatives,model.initialState,duration,sampleStep,request.solver as 'rk45'|'bdf2',parameters,isCancelled);
  if(isCancelled(request.runId))throw new Error('Simulation arrêtée.');const series:SimLabSeries[]=solved.states.map((values,index)=>({time:solved.time,values,label:model.stateNames[index],unit:model.id==='heat-plate-2d'?'K':model.id==='rlc-circuit'&&index===0?'A':model.id==='rlc-circuit'?'V':''}));const metrics=[];const metricIndex=request.modelId==='dc-motor-pid'?1:request.modelId==='rlc-circuit'?1:request.modelId==='heat-plate-2d'?0:0;metrics.push(...stepResponseMetrics(solved.time,solved.states[metricIndex]));
  let bode:SimLabRunResult['bode'];if(request.modelId==='rlc-circuit'){bode=frequencyResponse([1],[1,parameters.R*parameters.C,parameters.L*parameters.C]);const routh=routhHurwitz([parameters.L*parameters.C,parameters.R*parameters.C,1]);metrics.push(...marginMetrics(bode),{label:'Routh–Hurwitz',value:routh.stable?1:0,unit:routh.stable?'stable':'unstable'});}
  const data=solved.states[metricIndex];let peak=0;for(const v of data)peak=Math.max(peak,Math.abs(v));metrics.push({label:'Pic |y|',value:peak,unit:series[metricIndex].unit});
  return {runId:request.runId,modelId:request.modelId,solver:request.solver,stateNames:model.stateNames,time:solved.time,states:solved.states,series,field:solved.field,fieldWidth:solved.fieldWidth,fieldHeight:solved.fieldHeight,fieldUnit:request.modelId==='heat-plate-2d'?'K':undefined,bode,metrics:metrics.filter((m)=>Number.isFinite(m.value)),equations:model.equations,durationMs:Math.max(0,performance.now()-started),acceptedSteps:solved.acceptedSteps,rejectedSteps:solved.rejectedSteps,executedInWorker:true};
}
