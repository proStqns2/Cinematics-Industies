import { z } from 'zod';

export const SimLabSolverSchema = z.enum(['rk45', 'bdf2', 'crank-nicolson']);
export const SimLabModeSchema = z.enum(['script', 'blocks', 'field']);
export const SimLabModelIdSchema = z.enum([
  'dc-motor-pid', 'quarter-car', 'inverted-pendulum', 'mars-edl', 'rlc-circuit',
  'heat-plate-2d', 'robot-arm-2dof', 'counterflow-exchanger', 'van-der-pol', 'blank-script',
]);

export const SimLabRunRequestSchema = z.object({
  runId: z.string().min(1).max(100),
  modelId: SimLabModelIdSchema,
  solver: SimLabSolverSchema,
  parameters: z.record(z.string(), z.number().finite()).default({}),
  duration: z.number().positive().max(100000),
  sampleStep: z.number().positive().max(1000),
}).strict();

export const SimLabScriptRequestSchema = z.object({
  runId: z.string().min(1).max(100),
  source: z.string().min(1).max(40_000),
  language: z.enum(['matlab', 'python']),
  solver: z.enum(['rk45', 'bdf2']),
  parameters: z.record(z.string(), z.number().finite()).default({}),
  sampleStep: z.number().positive().max(1000).default(0.01),
}).strict();

export const SimLabBlockSchema = z.object({
  id: z.string().min(1).max(80),
  type: z.enum(['step', 'ramp', 'sine', 'gain', 'sum', 'product', 'integrator', 'derivative', 'saturation', 'dead-zone', 'transfer-function', 'scope']),
  label: z.string().max(120),
  value: z.number().finite().default(1),
  lower: z.number().finite().default(-1),
  upper: z.number().finite().default(1),
  numerator: z.array(z.number().finite()).max(12).default([1]),
  denominator: z.array(z.number().finite()).min(1).max(12).default([1, 1]),
}).strict();

export const SimLabWireSchema = z.object({
  id: z.string().min(1).max(120),
  source: z.string().min(1).max(80),
  target: z.string().min(1).max(80),
}).strict();

export const SimLabBlockRunRequestSchema = z.object({
  runId: z.string().min(1).max(100),
  blocks: z.array(SimLabBlockSchema).min(1).max(24),
  /** Present means the caller is using the explicit diagram graph, not legacy list order. */
  wires: z.array(SimLabWireSchema).max(64).optional(),
  duration: z.number().positive().max(100000),
  sampleStep: z.number().positive().max(1000),
}).strict();

export type SimLabSolver = z.infer<typeof SimLabSolverSchema>;
export type SimLabModelId = z.infer<typeof SimLabModelIdSchema>;
export type SimLabMode = z.infer<typeof SimLabModeSchema>;
export type SimLabBlock = z.infer<typeof SimLabBlockSchema>;

export interface SimLabParameterSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  value: number;
  step: number;
  unit: string;
}

export interface SimLabSeries {
  time: Float64Array;
  values: Float64Array;
  label: string;
  unit: string;
}

export interface SimLabRunResult {
  runId: string;
  modelId: SimLabModelId;
  solver: SimLabSolver;
  stateNames: string[];
  time: Float64Array;
  states: Float64Array[];
  series: SimLabSeries[];
  field?: Float32Array;
  fieldWidth?: number;
  fieldHeight?: number;
  fieldUnit?: string;
  bode?: { omega: Float64Array; gainDb: Float64Array; phaseDeg: Float64Array };
  metrics: Array<{ label: string; value: number; unit: string }>;
  equations: string[];
  durationMs: number;
  acceptedSteps: number;
  rejectedSteps: number;
  executedInWorker: true;
}

export interface SimLabVariableSummary {
  name: string;
  rows: number;
  columns: number;
  dtype: 'float64' | 'float32';
  min: number;
  max: number;
  rms: number;
  unit: string;
  values: Float64Array | Float32Array;
}

export interface SimLabScriptResult {
  runId: string;
  language: 'matlab' | 'python';
  variables: SimLabVariableSummary[];
  time?: Float64Array;
  states?: Float64Array[];
  stateNames?: string[];
  series: SimLabSeries[];
  warnings: string[];
  durationMs: number;
  executedInWorker: true;
}
