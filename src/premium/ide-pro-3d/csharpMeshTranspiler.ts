/**
 * Safe, zero-eval typed C# procedural 3D transpiler & sandboxed interpreter.
 * Parses `[Param(...)]` attributes, variable declarations, recursive-descent Math.* expressions,
 * `for` loops (bounded), `if / else` blocks, and `mb.Add*` / `MeshBuilder.Add*` calls.
 * Produces structured primitive commands rendered directly into Three.js BufferGeometry.
 */

import type {
  IdeDiagnostic,
  IdeParamDef,
  IdePrimitiveCommand,
} from './ideProSchema';

export interface CsharpCompileResult {
  ok: boolean;
  params: IdeParamDef[];
  commands: IdePrimitiveCommand[];
  diagnostics: IdeDiagnostic[];
  logs: string[];
  compileMs: number;
  iterationsExecuted: number;
}

const MAX_LOOP_ITERATIONS = 2000;
const MAX_PRIMITIVES = 450;

type EnvValue = number | string | boolean;

function stripCommentsPreserveLines(code: string): string {
  // Replace block comments while keeping newlines for accurate line numbers
  const noBlock = code.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  return noBlock
    .split('\n')
    .map((line) => {
      let inStr = false;
      for (let i = 0; i < line.length - 1; i += 1) {
        if (line[i] === '"' && line[i - 1] !== '\\') inStr = !inStr;
        if (!inStr && line[i] === '/' && line[i + 1] === '/') {
          return line.slice(0, i);
        }
      }
      return line;
    })
    .join('\n');
}

/**
 * Extract `[Param("Label", min, max, step)] public double Name = value;` metadata.
 */
export function extractCsharpParams(code: string): IdeParamDef[] {
  const results: IdeParamDef[] = [];
  const lines = code.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    const mAttr = line.match(
      /^\[Param\(\s*"([^"]+)"\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?:\s*,\s*(-?\d+(?:\.\d+)?))?\s*\)\]/
    );
    if (!mAttr) continue;

    // Look on same line or next non-empty line for field declaration
    const restSame = line.slice(mAttr[0].length).trim();
    let declLine = restSame;
    let lineNo = i + 1;
    if (!declLine && i + 1 < lines.length) {
      declLine = lines[i + 1].trim();
      lineNo = i + 2;
    }
    const mField = declLine.match(
      /(?:public|private|protected)?\s*(?:readonly\s+)?(?:double|float|int|decimal)\s+([A-Za-z_]\w*)\s*=\s*(-?\d+(?:\.\d+)?)\s*[fFdDmM]?\s*;/
    );
    if (!mField) continue;
    const min = Number(mAttr[2]);
    const max = Number(mAttr[3]);
    const step = mAttr[4] ? Number(mAttr[4]) : 1;
    const defVal = Number(mField[2]);
    if ([min, max, step, defVal].every(Number.isFinite)) {
      results.push({
        name: mField[1],
        label: mAttr[1],
        min,
        max: max > min ? max : min + 10,
        step: step > 0 ? step : 1,
        defaultValue: defVal,
        line: lineNo,
      });
    }
  }
  return results;
}

// ─── Safe Recursive-Descent Expression Evaluator (zero eval / Function) ─────

interface ExprToken {
  type: 'num' | 'str' | 'id' | 'op' | 'punct';
  val: string;
}

function tokenizeExpr(src: string): ExprToken[] {
  const out: ExprToken[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '"') {
      let j = i + 1;
      let s = '';
      while (j < src.length && src[j] !== '"') {
        if (src[j] === '\\' && j + 1 < src.length) {
          s += src[j + 1];
          j += 2;
        } else {
          s += src[j];
          j += 1;
        }
      }
      out.push({ type: 'str', val: s });
      i = j + 1;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j += 1;
      // Optional C# numeric suffix f/d/m
      if (/[fFdDmM]/.test(src[j] ?? '')) {
        out.push({ type: 'num', val: src.slice(i, j) });
        i = j + 1;
      } else {
        out.push({ type: 'num', val: src.slice(i, j) });
        i = j;
      }
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_.]/.test(src[j])) j += 1;
      out.push({ type: 'id', val: src.slice(i, j) });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (['<=', '>=', '==', '!=', '&&', '||'].includes(two)) {
      out.push({ type: 'op', val: two });
      i += 2;
      continue;
    }
    if ('+-*/%<>!?:'.includes(ch)) {
      out.push({ type: 'op', val: ch });
      i += 1;
      continue;
    }
    if ('(),'.includes(ch)) {
      out.push({ type: 'punct', val: ch });
      i += 1;
      continue;
    }
    throw new Error(`Caractère inattendu '${ch}' dans l'expression.`);
  }
  return out;
}

function evalExpression(src: string, env: Record<string, EnvValue>): EnvValue {
  const tokens = tokenizeExpr(src.trim());
  if (tokens.length === 0) return 0;
  let pos = 0;

  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  const toNum = (v: EnvValue): number => {
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  const toBool = (v: EnvValue): boolean => {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    return v.length > 0;
  };

  const parseTernary = (): EnvValue => {
    const cond = parseOr();
    if (peek()?.type === 'op' && peek()?.val === '?') {
      next();
      const tVal = parseTernary();
      if (peek()?.val !== ':') throw new Error("':' attendu dans l'opérateur ternaire.");
      next();
      const fVal = parseTernary();
      return toBool(cond) ? tVal : fVal;
    }
    return cond;
  };

  const parseOr = (): EnvValue => {
    let left = parseAnd();
    while (peek()?.val === '||') {
      next();
      const right = parseAnd();
      left = toBool(left) || toBool(right);
    }
    return left;
  };

  const parseAnd = (): EnvValue => {
    let left = parseEq();
    while (peek()?.val === '&&') {
      next();
      const right = parseEq();
      left = toBool(left) && toBool(right);
    }
    return left;
  };

  const parseEq = (): EnvValue => {
    let left = parseRel();
    while (peek()?.val === '==' || peek()?.val === '!=') {
      const op = next().val;
      const right = parseRel();
      left = op === '==' ? left === right : left !== right;
    }
    return left;
  };

  const parseRel = (): EnvValue => {
    let left = parseAdd();
    while (['<', '<=', '>', '>='].includes(peek()?.val ?? '')) {
      const op = next().val;
      const right = parseAdd();
      const a = toNum(left);
      const b = toNum(right);
      if (op === '<') left = a < b;
      else if (op === '<=') left = a <= b;
      else if (op === '>') left = a > b;
      else left = a >= b;
    }
    return left;
  };

  const parseAdd = (): EnvValue => {
    let left = parseMul();
    while (peek()?.val === '+' || peek()?.val === '-') {
      const op = next().val;
      const right = parseMul();
      if (op === '+' && (typeof left === 'string' || typeof right === 'string')) {
        left = String(left) + String(right);
      } else {
        left = op === '+' ? toNum(left) + toNum(right) : toNum(left) - toNum(right);
      }
    }
    return left;
  };

  const parseMul = (): EnvValue => {
    let left = parseUnary();
    while (['*', '/', '%'].includes(peek()?.val ?? '')) {
      const op = next().val;
      const right = parseUnary();
      const a = toNum(left);
      const b = toNum(right);
      if (op === '*') left = a * b;
      else if (op === '/') left = b === 0 ? 0 : a / b;
      else left = b === 0 ? 0 : a % b;
    }
    return left;
  };

  const parseUnary = (): EnvValue => {
    if (peek()?.val === '-') {
      next();
      return -toNum(parseUnary());
    }
    if (peek()?.val === '+') {
      next();
      return toNum(parseUnary());
    }
    if (peek()?.val === '!') {
      next();
      return !toBool(parseUnary());
    }
    return parsePrimary();
  };

  const parsePrimary = (): EnvValue => {
    const t = peek();
    if (!t) throw new Error('Expression incomplète.');
    if (t.type === 'num') {
      next();
      return Number(t.val);
    }
    if (t.type === 'str') {
      next();
      return t.val;
    }
    if (t.type === 'punct' && t.val === '(') {
      next();
      // Optional C# numeric cast like (double)x or (int)x
      if (
        peek()?.type === 'id' &&
        ['double', 'float', 'int', 'decimal'].includes(peek()!.val) &&
        tokens[pos + 1]?.val === ')'
      ) {
        const castType = next().val;
        next(); // ')'
        const val = toNum(parseUnary());
        return castType === 'int' ? Math.trunc(val) : val;
      }
      const v = parseTernary();
      if (peek()?.val !== ')') throw new Error("Parenthèse fermante ')' manquante.");
      next();
      return v;
    }
    if (t.type === 'id') {
      const id = next().val;
      if (id === 'true') return true;
      if (id === 'false') return false;
      if (id === 'Math.PI' || id === 'MathF.PI') return Math.PI;
      if (id === 'Math.E' || id === 'Math.Tau') return id === 'Math.E' ? Math.E : Math.PI * 2;

      // Function call Math.Sin(...) etc.
      if (peek()?.val === '(') {
        next();
        const args: number[] = [];
        while (peek() && peek()!.val !== ')') {
          args.push(toNum(parseTernary()));
          if (peek()?.val === ',') next();
        }
        if (peek()?.val !== ')') throw new Error(`')' manquant après ${id}(...).`);
        next();
        const fn = id.replace(/^MathF?\./, '');
        switch (fn) {
          case 'Sin': return Math.sin(args[0] ?? 0);
          case 'Cos': return Math.cos(args[0] ?? 0);
          case 'Tan': return Math.tan(args[0] ?? 0);
          case 'Asin': return Math.asin(args[0] ?? 0);
          case 'Acos': return Math.acos(args[0] ?? 0);
          case 'Atan': return Math.atan(args[0] ?? 0);
          case 'Atan2': return Math.atan2(args[0] ?? 0, args[1] ?? 1);
          case 'Sqrt': return Math.sqrt(Math.max(0, args[0] ?? 0));
          case 'Abs': return Math.abs(args[0] ?? 0);
          case 'Pow': return Math.pow(args[0] ?? 0, args[1] ?? 1);
          case 'Min': return Math.min(args[0] ?? 0, args[1] ?? 0);
          case 'Max': return Math.max(args[0] ?? 0, args[1] ?? 0);
          case 'Round': return Math.round(args[0] ?? 0);
          case 'Floor': return Math.floor(args[0] ?? 0);
          case 'Ceiling': return Math.ceil(args[0] ?? 0);
          case 'Sign': return Math.sign(args[0] ?? 0);
          case 'Log': return Math.log(Math.max(1e-9, args[0] ?? 1));
          case 'Exp': return Math.exp(args[0] ?? 0);
          case 'DegToRad': return ((args[0] ?? 0) * Math.PI) / 180;
          case 'RadToDeg': return ((args[0] ?? 0) * 180) / Math.PI;
          case 'Lerp': {
            const a = args[0] ?? 0;
            const b = args[1] ?? 0;
            const t = args[2] ?? 0;
            return a + (b - a) * t;
          }
          case 'Clamp': return Math.min(args[2] ?? 1, Math.max(args[1] ?? 0, args[0] ?? 0));
          default:
            throw new Error(`Fonction C# non supportée : ${id}()`);
        }
      }

      if (id in env) return env[id];
      throw new Error(`Identifiant C# inconnu : '${id}'`);
    }
    throw new Error(`Jeton inattendu '${t.val}'.`);
  };

  return parseTernary();
}

function splitTopLevelArgs(argStr: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let inStr = false;
  let start = 0;
  for (let i = 0; i < argStr.length; i += 1) {
    const ch = argStr[i];
    if (ch === '"' && argStr[i - 1] !== '\\') inStr = !inStr;
    if (inStr) continue;
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    else if (ch === ',' && depth === 0) {
      args.push(argStr.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = argStr.slice(start).trim();
  if (tail) args.push(tail);
  return args;
}

function findMatchingBrace(code: string, openIdx: number): number {
  let depth = 0;
  let inStr = false;
  for (let i = openIdx; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === '"' && code[i - 1] !== '\\') inStr = !inStr;
    if (inStr) continue;
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findMatchingParen(code: string, openIdx: number): number {
  let depth = 0;
  let inStr = false;
  for (let i = openIdx; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === '"' && code[i - 1] !== '\\') inStr = !inStr;
    if (inStr) continue;
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function lineNumberAt(src: string, idx: number): number {
  let ln = 1;
  for (let i = 0; i < idx && i < src.length; i += 1) {
    if (src[i] === '\n') ln += 1;
  }
  return ln;
}

function columnNumberAt(src: string, idx: number): number {
  const previousNewline = src.lastIndexOf('\n', Math.max(0, idx - 1));
  return Math.max(1, idx - previousNewline);
}

function buildPrimitiveFromCall(
  method: string,
  rawArgs: string[],
  env: Record<string, EnvValue>,
  index: number,
  line: number
): IdePrimitiveCommand | null {
  const posVals: EnvValue[] = [];
  const named: Record<string, EnvValue> = {};

  for (const raw of rawArgs) {
    const namedMatch = raw.match(/^([A-Za-z_]\w*)\s*:\s*([\s\S]+)$/);
    if (namedMatch) {
      named[namedMatch[1].toLowerCase()] = evalExpression(namedMatch[2], env);
    } else {
      posVals.push(evalExpression(raw, env));
    }
  }

  // Support genuine C# overload: either (name, dim1, ..., color) OR (dim1, ..., color, name)
  let leadingName: string | undefined;
  if (typeof posVals[0] === 'string' && !posVals[0].startsWith('#')) {
    leadingName = String(posVals.shift());
  }

  const num = (i: number, keys: string[], fallback: number): number => {
    for (const k of keys) {
      if (k in named) {
        const n = Number(named[k]);
        if (Number.isFinite(n)) return n;
      }
    }
    const v = posVals[i];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    return fallback;
  };

  const str = (i: number, keys: string[], fallback: string): string => {
    if (keys.includes('name') && leadingName) return leadingName;
    for (const k of keys) {
      if (k in named && typeof named[k] === 'string') return String(named[k]);
    }
    const v = posVals[i];
    if (typeof v === 'string' && v.trim()) return v;
    return fallback;
  };

  const id = `cs-prim-${index}`;
  const base = {
    id,
    metalness: 0.78,
    roughness: 0.26,
    sourceLine: line,
  };

  switch (method) {
    case 'AddBox':
    case 'AddPlate': {
      const w = Math.max(0.5, num(0, ['w', 'width'], 40));
      const h = Math.max(0.5, num(1, ['h', 'height', 'thickness'], 12));
      const d = Math.max(0.5, num(2, ['d', 'depth'], 40));
      return {
        ...base,
        kind: 'box',
        name: str(7, ['name'], `${method === 'AddPlate' ? 'Plate' : 'Box'}_${index}`),
        color: str(6, ['color'], method === 'AddPlate' ? '#475569' : '#cbd5e1'),
        position: [num(3, ['x'], 0), num(4, ['y'], h / 2), num(5, ['z'], 0)],
        rotationDeg: [num(8, ['rx'], 0), num(9, ['ry'], 0), num(10, ['rz'], 0)],
        params: { w, h, d },
      };
    }
    case 'AddCylinder':
    case 'AddShaft': {
      const r = Math.max(0.5, num(0, ['r', 'radius'], 10));
      const h = Math.max(0.5, num(1, ['h', 'height', 'length'], 40));
      return {
        ...base,
        kind: 'cylinder',
        name: str(6, ['name'], `${method === 'AddShaft' ? 'Shaft' : 'Cylinder'}_${index}`),
        color: str(5, ['color'], '#cbd5e1'),
        position: [num(2, ['x'], 0), num(3, ['y'], h / 2), num(4, ['z'], 0)],
        rotationDeg: [num(7, ['rx'], 0), num(8, ['ry'], 0), num(9, ['rz'], 0)],
        params: { r, h },
      };
    }
    case 'AddTube': {
      const rOut = Math.max(1, num(0, ['rout', 'radius'], 22));
      const rIn = Math.max(0.5, Math.min(rOut - 0.5, num(1, ['rin', 'innerradius'], rOut * 0.6)));
      const h = Math.max(0.5, num(2, ['h', 'height'], 30));
      return {
        ...base,
        kind: 'tube',
        name: str(7, ['name'], `Tube_${index}`),
        color: str(6, ['color'], '#38bdf8'),
        position: [num(3, ['x'], 0), num(4, ['y'], h / 2), num(5, ['z'], 0)],
        rotationDeg: [num(8, ['rx'], 0), num(9, ['ry'], 0), num(10, ['rz'], 0)],
        params: { rOut, rIn, h },
      };
    }
    case 'AddSphere': {
      const r = Math.max(0.5, num(0, ['r', 'radius'], 12));
      return {
        ...base,
        kind: 'sphere',
        name: str(5, ['name'], `Sphere_${index}`),
        color: str(4, ['color'], '#20b879'),
        position: [num(1, ['x'], 0), num(2, ['y'], r), num(3, ['z'], 0)],
        rotationDeg: [0, 0, 0],
        params: { r },
      };
    }
    case 'AddCone': {
      const rBottom = Math.max(0.2, num(0, ['rbottom', 'radius'], 14));
      const rTop = Math.max(0, num(1, ['rtop'], 2));
      const h = Math.max(0.5, num(2, ['h', 'height'], 28));
      return {
        ...base,
        kind: 'cone',
        name: str(7, ['name'], `Cone_${index}`),
        color: str(6, ['color'], '#f59e0b'),
        position: [num(3, ['x'], 0), num(4, ['y'], h / 2), num(5, ['z'], 0)],
        rotationDeg: [num(8, ['rx'], 0), num(9, ['ry'], 0), num(10, ['rz'], 0)],
        params: { rBottom, rTop, h },
      };
    }
    case 'AddTorus': {
      const rMajor = Math.max(2, num(0, ['rmajor', 'radius'], 20));
      const rTube = Math.max(0.5, num(1, ['rtube', 'tube'], 4));
      return {
        ...base,
        kind: 'torus',
        name: str(6, ['name'], `Torus_${index}`),
        color: str(5, ['color'], '#f59e0b'),
        position: [num(2, ['x'], 0), num(3, ['y'], rTube), num(4, ['z'], 0)],
        rotationDeg: [num(7, ['rx'], 0), num(8, ['ry'], 0), num(9, ['rz'], 0)],
        params: { rMajor, rTube },
      };
    }
    case 'AddGear': {
      const teeth = Math.max(6, Math.min(96, Math.round(num(0, ['teeth', 'z'], 20))));
      const moduleMm = Math.max(0.5, num(1, ['module', 'modulemm', 'm'], 2.5));
      const thickness = Math.max(1, num(2, ['thickness', 'h', 'height'], 14));
      const boreR = Math.max(0, num(3, ['borer', 'bore'], 6));
      return {
        ...base,
        kind: 'gear',
        name: str(8, ['name'], `Gear_Z${teeth}_${index}`),
        color: str(7, ['color'], '#cbd5e1'),
        position: [num(4, ['x'], 0), num(5, ['y'], thickness / 2), num(6, ['z'], 0)],
        rotationDeg: [0, num(9, ['ry'], 0), 0],
        params: { teeth, moduleMm, thickness, boreR },
      };
    }
    case 'AddSpring': {
      const coilR = Math.max(3, num(0, ['coilr', 'radius'], 24));
      const wireR = Math.max(0.5, num(1, ['wirer'], 3.5));
      const turns = Math.max(1, Math.min(28, num(2, ['turns'], 7)));
      const height = Math.max(5, num(3, ['height', 'h'], 90));
      return {
        ...base,
        kind: 'spring',
        name: str(8, ['name'], `Spring_${index}`),
        color: str(7, ['color'], '#20b879'),
        position: [num(4, ['x'], 0), num(5, ['y'], height / 2), num(6, ['z'], 0)],
        rotationDeg: [0, 0, 0],
        params: { coilR, wireR, turns, height },
      };
    }
    case 'AddFlange': {
      const rOut = Math.max(4, num(0, ['rout', 'radius'], 38));
      const rIn = Math.max(0, Math.min(rOut * 0.78, num(1, ['rin', 'bore'], 12)));
      const h = Math.max(1, num(2, ['h', 'height', 'thickness'], 10));
      const bolts = Math.max(0, Math.min(18, Math.round(num(3, ['bolts', 'boltcount'], 6))));
      return {
        ...base,
        kind: 'flange',
        name: str(8, ['name'], `Flange_${index}`),
        color: str(7, ['color'], '#94a3b8'),
        position: [num(4, ['x'], 0), num(5, ['y'], h / 2), num(6, ['z'], 0)],
        rotationDeg: [0, 0, 0],
        params: { rOut, rIn, h, bolts },
      };
    }
    case 'AddHexBolt': {
      const mDia = Math.max(3, num(0, ['dia', 'm', 'diameter'], 10));
      const len = Math.max(6, num(1, ['len', 'length', 'h'], 38));
      return {
        ...base,
        kind: 'hex_bolt',
        name: str(6, ['name'], `Bolt_M${Math.round(mDia)}_${index}`),
        color: str(5, ['color'], '#cbd5e1'),
        position: [num(2, ['x'], 0), num(3, ['y'], len / 2), num(4, ['z'], 0)],
        rotationDeg: [0, 0, 0],
        metalness: 0.85,
        roughness: 0.24,
        params: { r: mDia / 2, h: len, headR: mDia * 0.9 },
      };
    }
    case 'AddBearing': {
      const rOut = Math.max(8, num(0, ['rout', 'radius'], 26));
      const rIn = Math.max(2, Math.min(rOut - 4, num(1, ['rin', 'bore'], 12)));
      const w = Math.max(4, num(2, ['w', 'width', 'h'], 14));
      return {
        ...base,
        kind: 'bearing',
        name: str(7, ['name'], `Bearing_${index}`),
        color: str(6, ['color'], '#94a3b8'),
        position: [num(3, ['x'], 0), num(4, ['y'], w / 2), num(5, ['z'], 0)],
        rotationDeg: [0, 0, 0],
        metalness: 0.9,
        roughness: 0.18,
        params: { rOut, rIn, w },
      };
    }
    case 'AddPolygon': {
      const sides = Math.max(3, Math.min(16, Math.round(num(0, ['sides', 'n'], 6))));
      const r = Math.max(2, num(1, ['r', 'radius'], 20));
      const h = Math.max(1, num(2, ['h', 'height'], 14));
      return {
        ...base,
        kind: 'polygon',
        name: str(7, ['name'], `Poly${sides}_${index}`),
        color: str(6, ['color'], '#38bdf8'),
        position: [num(3, ['x'], 0), num(4, ['y'], h / 2), num(5, ['z'], 0)],
        rotationDeg: [0, 0, 0],
        params: { sides, r, h },
      };
    }
    case 'BooleanSubtract':
    case 'BooleanUnion':
    case 'BooleanIntersect': {
      const targetName = str(0, ['target', 'a'], '');
      const toolName = str(1, ['tool', 'b'], '');
      const resultName = str(2, ['name', 'result'], targetName || `Csg_${index}`);
      const color = str(3, ['color'], '#00f0ff');
      const kind =
        method === 'BooleanUnion'
          ? 'csg_union'
          : method === 'BooleanIntersect'
            ? 'csg_intersect'
            : 'csg_subtract';
      return {
        ...base,
        kind,
        name: resultName,
        targetName,
        toolName,
        color,
        position: [0, 0, 0],
        rotationDeg: [0, 0, 0],
        params: {},
      };
    }
    default:
      return null;
  }
}

export function transpileAndExecuteCsharp(
  sourceCode: string,
  paramOverrides: Record<string, number> = {}
): CsharpCompileResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const diagnostics: IdeDiagnostic[] = [];
  const commands: IdePrimitiveCommand[] = [];
  const logs: string[] = [];
  const clean = stripCommentsPreserveLines(sourceCode);
  const params = extractCsharpParams(sourceCode);

  // Seed environment with [Param] fields and plain class-level numeric fields
  const env: Record<string, EnvValue> = {};
  for (const p of params) {
    env[p.name] =
      typeof paramOverrides[p.name] === 'number' && Number.isFinite(paramOverrides[p.name])
        ? paramOverrides[p.name]
        : p.defaultValue;
  }

  // Locate `Build(MeshBuilder <var>) { ... }` body or fall back to entire code block
  let builderVar = 'mb';
  let bodyStart = 0;
  let bodyEnd = clean.length;
  const mBuild = clean.match(
    /void\s+Build\s*\(\s*(?:I?MeshBuilder)\s+([A-Za-z_]\w*)\s*\)\s*\{/
  );
  if (mBuild && mBuild.index !== undefined) {
    builderVar = mBuild[1];
    const openBrace = clean.indexOf('{', mBuild.index);
    const closeBrace = findMatchingBrace(clean, openBrace);
    if (closeBrace < 0) {
      diagnostics.push({
        line: lineNumberAt(clean, openBrace),
        column: columnNumberAt(clean, openBrace),
        severity: 'error',
        message: "Accolade fermante '}' manquante pour la méthode Build(...).",
      });
      return {
        ok: false,
        params,
        commands: [],
        diagnostics,
        logs,
        compileMs: 0,
        iterationsExecuted: 0,
      };
    }
    bodyStart = openBrace + 1;
    bodyEnd = closeBrace;
  } else {
    diagnostics.push({
      line: 1,
      column: 1,
      severity: 'info',
      message: 'Méthode void Build(MeshBuilder mb) absente — exécution directe des instructions.',
    });
  }

  let iterations = 0;

  const execStatementUpdate = (stmt: string, localEnv: Record<string, EnvValue>) => {
    const s = stmt.trim();
    if (!s) return;
    const mInc = s.match(/^([A-Za-z_]\w*)\s*(\+\+|--)$/);
    if (mInc) {
      const cur = Number(localEnv[mInc[1]] ?? 0);
      localEnv[mInc[1]] = mInc[2] === '++' ? cur + 1 : cur - 1;
      return;
    }
    const mComp = s.match(/^([A-Za-z_]\w*)\s*(\+=|-=|\*=|\/=)\s*([\s\S]+)$/);
    if (mComp) {
      const cur = Number(localEnv[mComp[1]] ?? 0);
      const rhs = Number(evalExpression(mComp[3], localEnv));
      if (mComp[2] === '+=') localEnv[mComp[1]] = cur + rhs;
      else if (mComp[2] === '-=') localEnv[mComp[1]] = cur - rhs;
      else if (mComp[2] === '*=') localEnv[mComp[1]] = cur * rhs;
      else if (rhs !== 0) localEnv[mComp[1]] = cur / rhs;
      return;
    }
    const mDecl = s.match(
      /^(?:var|double|float|int|decimal|string|bool)\s+([A-Za-z_]\w*)\s*=\s*([\s\S]+)$/
    );
    if (mDecl) {
      localEnv[mDecl[1]] = evalExpression(mDecl[2], localEnv);
      return;
    }
    const mAssign = s.match(/^([A-Za-z_]\w*)\s*=\s*([\s\S]+)$/);
    if (mAssign) {
      localEnv[mAssign[1]] = evalExpression(mAssign[2], localEnv);
    }
  };

  const execBlock = (start: number, end: number, scope: Record<string, EnvValue>) => {
    let i = start;
    while (i < end) {
      while (i < end && /\s/.test(clean[i])) i += 1;
      if (i >= end) break;
      if (clean[i] === ';') {
        i += 1;
        continue;
      }

      const slice = clean.slice(i, end);

      // `for (init; cond; step) { body }`
      if (/^for\s*\(/.test(slice)) {
        const openP = clean.indexOf('(', i);
        const closeP = findMatchingParen(clean, openP);
        if (closeP < 0 || closeP >= end) {
          diagnostics.push({
            line: lineNumberAt(clean, i),
        column: columnNumberAt(clean, i),
            severity: 'error',
            message: "Parenthèse fermante manquante dans la boucle 'for'.",
          });
          return;
        }
        const header = clean.slice(openP + 1, closeP);
        const parts = header.split(';');
        if (parts.length !== 3) {
          diagnostics.push({
            line: lineNumberAt(clean, i),
        column: columnNumberAt(clean, i),
            severity: 'error',
            message: "Syntaxe 'for (init; cond; step)' attendue.",
          });
          return;
        }
        let bodyOpen = closeP + 1;
        while (bodyOpen < end && /\s/.test(clean[bodyOpen])) bodyOpen += 1;
        if (clean[bodyOpen] !== '{') {
          diagnostics.push({
            line: lineNumberAt(clean, bodyOpen),
        column: columnNumberAt(clean, bodyOpen),
            severity: 'error',
            message: "Accolade '{' requise pour le bloc 'for'.",
          });
          return;
        }
        const bodyClose = findMatchingBrace(clean, bodyOpen);
        if (bodyClose < 0 || bodyClose > end) {
          diagnostics.push({
            line: lineNumberAt(clean, bodyOpen),
        column: columnNumberAt(clean, bodyOpen),
            severity: 'error',
            message: "Accolade '}' manquante pour le bloc 'for'.",
          });
          return;
        }

        const loopScope: Record<string, EnvValue> = { ...scope };
        try {
          execStatementUpdate(parts[0], loopScope);
          while (true) {
            iterations += 1;
            if (iterations > MAX_LOOP_ITERATIONS) {
              diagnostics.push({
                line: lineNumberAt(clean, i),
        column: columnNumberAt(clean, i),
                severity: 'warning',
                message: `Limite de sécurité atteinte (${MAX_LOOP_ITERATIONS} itérations de boucle).`,
              });
              break;
            }
            const condStr = parts[1].trim();
            if (condStr && !evalExpression(condStr, loopScope)) break;
            execBlock(bodyOpen + 1, bodyClose, loopScope);
            execStatementUpdate(parts[2], loopScope);
          }
        } catch (err) {
          diagnostics.push({
            line: lineNumberAt(clean, i),
        column: columnNumberAt(clean, i),
            severity: 'error',
            message: err instanceof Error ? err.message : String(err),
          });
          return;
        }
        i = bodyClose + 1;
        continue;
      }

      // `if (cond) { ... } else { ... }`
      if (/^if\s*\(/.test(slice)) {
        const openP = clean.indexOf('(', i);
        const closeP = findMatchingParen(clean, openP);
        if (closeP < 0 || closeP >= end) {
          diagnostics.push({
            line: lineNumberAt(clean, i),
        column: columnNumberAt(clean, i),
            severity: 'error',
            message: "Parenthèse manquante dans 'if'.",
          });
          return;
        }
        let bOpen = closeP + 1;
        while (bOpen < end && /\s/.test(clean[bOpen])) bOpen += 1;
        if (clean[bOpen] !== '{') {
          diagnostics.push({
            line: lineNumberAt(clean, bOpen),
        column: columnNumberAt(clean, bOpen),
            severity: 'error',
            message: "Accolade '{' requise pour le bloc 'if'.",
          });
          return;
        }
        const bClose = findMatchingBrace(clean, bOpen);
        if (bClose < 0 || bClose > end) return;

        let condVal = false;
        try {
          condVal = Boolean(evalExpression(clean.slice(openP + 1, closeP), scope));
        } catch (err) {
          diagnostics.push({
            line: lineNumberAt(clean, i),
        column: columnNumberAt(clean, i),
            severity: 'error',
            message: err instanceof Error ? err.message : String(err),
          });
          return;
        }

        let nextIdx = bClose + 1;
        while (nextIdx < end && /\s/.test(clean[nextIdx])) nextIdx += 1;
        let elseOpen = -1;
        let elseClose = -1;
        if (/^else\b/.test(clean.slice(nextIdx, end))) {
          elseOpen = nextIdx + 4;
          while (elseOpen < end && /\s/.test(clean[elseOpen])) elseOpen += 1;
          if (clean[elseOpen] === '{') {
            elseClose = findMatchingBrace(clean, elseOpen);
          }
        }

        if (condVal) {
          execBlock(bOpen + 1, bClose, scope);
        } else if (elseOpen >= 0 && elseClose > elseOpen) {
          execBlock(elseOpen + 1, elseClose, scope);
        }
        i = elseClose >= 0 ? elseClose + 1 : bClose + 1;
        continue;
      }

      // Regular statement terminated by `;`
      let semi = i;
      let inStr = false;
      while (semi < end) {
        if (clean[semi] === '"' && clean[semi - 1] !== '\\') inStr = !inStr;
        if (!inStr && clean[semi] === ';') break;
        semi += 1;
      }
      const stmt = clean.slice(i, semi).trim();
      const ln = lineNumberAt(clean, i);
      const col = columnNumberAt(clean, i);
      i = semi + 1;
      if (!stmt) continue;

      // Ignore using / namespace lines if running top-level
      if (/^(using|namespace|public\s+class|class)\b/.test(stmt)) continue;

      // Console.WriteLine(...)
      const mLog = stmt.match(/^Console\.WriteLine\s*\(([\s\S]*)\)$/);
      if (mLog) {
        try {
          logs.push(String(evalExpression(mLog[1], scope)));
        } catch (err) {
          diagnostics.push({
            line: ln,
            column: col,
            severity: 'warning',
            message: `Console.WriteLine: ${err instanceof Error ? err.message : String(err)}`,
          });
        }
        continue;
      }

      // MeshBuilder call: mb.AddGear(...) or MeshBuilder.AddBox(...)
      const callRe = new RegExp(
        `^(?:${builderVar}|MeshBuilder|mb)\\.([A-Za-z_][A-Za-z0-9_]*)\\s*\\(([\\s\\S]*)\\)$`
      );
      const mCall = stmt.match(callRe);
      if (mCall) {
        if (commands.length >= MAX_PRIMITIVES) {
          diagnostics.push({
            line: ln,
            column: col,
            severity: 'warning',
            message: `Budget géométrique atteint (${MAX_PRIMITIVES} primitives max).`,
          });
          continue;
        }
        try {
          const args = splitTopLevelArgs(mCall[2]);
          const prim = buildPrimitiveFromCall(mCall[1], args, scope, commands.length + 1, ln);
          if (prim) {
            commands.push(prim);
          } else {
            diagnostics.push({
              line: ln,
            column: col,
              severity: 'error',
              message: `Méthode MeshBuilder inconnue : '${mCall[1]}'. Consultez MeshBuilder.cs.`,
            });
          }
        } catch (err) {
          diagnostics.push({
            line: ln,
            column: col,
            severity: 'error',
            message: err instanceof Error ? err.message : String(err),
          });
        }
        continue;
      }

      // Variable declaration / assignment
      try {
        execStatementUpdate(stmt, scope);
      } catch (err) {
        diagnostics.push({
          line: ln,
            column: col,
          severity: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
  };

  execBlock(bodyStart, bodyEnd, env);

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const hasErrors = diagnostics.some((d) => d.severity === 'error');
  return {
    ok: !hasErrors,
    params,
    commands,
    diagnostics,
    logs,
    compileMs: Number((t1 - t0).toFixed(2)),
    iterationsExecuted: iterations,
  };
}
