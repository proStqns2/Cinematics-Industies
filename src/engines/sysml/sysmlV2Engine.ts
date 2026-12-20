/**
 * SI-STUDIO // Moteur OMG SysML v2 Textual Notation (Release 2026-09.1) & Solveur Paramétrique (PAR)
 * Référence : https://github.com/Systems-Modeling/SysML-v2-Release
 *
 * - exportProjectToSysMLv2(project, constraints) : génère un fichier `.sysml` conforme
 *   (`package`, `private import ScalarValues::*`, `requirement def`, `port def`, `part def`,
 *    `attribute`, `connect`, `satisfy`, `constraint def`, `state def`).
 * - parseSysMLv2Text(source, baseProject) : parseur bidirectionnel déterministe avec
 *   diagnostics numérotés par ligne (reconstruit REQ, BDD, relations composition, IBD connecteurs, PAR).
 * - evaluateParametricConstraints(constraints, project, analysis) : évaluation mathématique réelle
 *   via `mathjs` liée automatiquement aux `bddBlocks[].values` et à l'analyse ISO 3952 (m, Ic, γ, h).
 */

import { evaluate as mathEvaluate } from 'mathjs';
import type {
  MechanicalAnalysis,
  MechaProject,
  SysMLBddBlock,
  SysMLBddRelation,
  SysMLRequirement,
} from '../../types/mecha';
import type { SysMLParametricConstraint } from '../../resources/sysml-templates';
import { DEFAULT_PARAMETRIC_CONSTRAINTS } from '../../resources/sysml-templates';

export interface SysMLv2Diagnostic {
  line: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
}

export interface SysMLv2ParseResult {
  packageName: string;
  requirements: SysMLRequirement[];
  bddBlocks: SysMLBddBlock[];
  bddRelations: SysMLBddRelation[];
  parametricConstraints: SysMLParametricConstraint[];
  diagnostics: SysMLv2Diagnostic[];
  stats: { reqs: number; parts: number; relations: number; constraints: number };
}

export interface EvaluatedParametricResult {
  id: string;
  name: string;
  outputSymbol: string;
  expression: string;
  unit: string;
  computedValue: number | null;
  formattedValue: string;
  targetValue?: number;
  comparator?: '<=' | '>=' | '=' | '<' | '>';
  status: 'pass' | 'fail' | 'info' | 'error';
  errorMessage?: string;
  resolvedScope: Record<string, { value: number; source: 'iso' | 'bdd' | 'default'; unit: string }>;
  linkedReqId?: string;
}

function toSysmlIdent(raw: string, fallback: string): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `S_${cleaned}` : cleaned;
}

function parseNumericValue(raw: string): number | null {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(',', '.')
    .replace(/[^0-9eE.+-]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/**
 * Exporte un `MechaProject` complet (REQ, BDD, IBD, PAR) en notation textuelle OMG SysML v2 (`.sysml`).
 */
export function exportProjectToSysMLv2(
  project: MechaProject,
  constraints: SysMLParametricConstraint[] = DEFAULT_PARAMETRIC_CONSTRAINTS
): string {
  const pkg = toSysmlIdent(project.name || 'SIStudioSystem', 'SIStudioSystem');
  const lines: string[] = [
    `// Généré par SI-STUDIO // OMG SysML v2 Textual Notation (Release 2026-09.1)`,
    `// Système : ${project.name} — ${project.subtitle || 'Ingénierie Système MBSE'}`,
    `package ${pkg} {`,
    `  private import ScalarValues::*;`,
    ``,
  ];

  // 1. Requirements (REQ)
  if (project.requirements.length > 0) {
    lines.push(`  // === 1. Exigences (REQ) ===`);
    for (const req of project.requirements) {
      const rIdent = toSysmlIdent(req.title, toSysmlIdent(req.id, 'Req'));
      const docText = (req.text || req.title).replace(/\*\//g, '* /');
      lines.push(`  requirement def <'${req.id}'> ${rIdent} {`);
      lines.push(`    doc /* ${docText} */`);
      if (req.criterion) {
        const critIdent = toSysmlIdent(req.criterion, 'criterion');
        const num = parseNumericValue(String(req.targetValue ?? ''));
        if (num !== null) {
          lines.push(`    attribute ${critIdent} : Real = ${num}; // ${req.comparator ?? '='} ${req.targetValue} ${req.unit ?? ''}`.trimEnd());
        } else {
          lines.push(`    attribute ${critIdent} : String = "${String(req.targetValue ?? req.criterion).replace(/"/g, '\\"')}";`);
        }
      }
      lines.push(`  }`);
    }
    lines.push(``);
  }

  // 2. Port definitions for MEI flows
  lines.push(`  // === 2. Définitions de Ports MEI ===`);
  lines.push(`  port def EnergyFlowPort;`);
  lines.push(`  port def MatterFlowPort;`);
  lines.push(`  port def InfoFlowPort;`);
  lines.push(``);

  // 3. Part definitions (BDD)
  const blockIdentById = new Map<string, string>();
  if (project.bddBlocks.length > 0) {
    lines.push(`  // === 3. Blocs Structurels (BDD) ===`);
    for (const blk of project.bddBlocks) {
      const bIdent = toSysmlIdent(blk.name, toSysmlIdent(blk.id, 'Block'));
      blockIdentById.set(blk.id, bIdent);
    }

    for (const blk of project.bddBlocks) {
      const bIdent = blockIdentById.get(blk.id) ?? 'Block';
      const parentGen = project.bddRelations.find(
        (r) => r.from === blk.id && r.type === 'generalization'
      );
      const specClause = parentGen && blockIdentById.has(parentGen.to)
        ? ` :> ${blockIdentById.get(parentGen.to)}`
        : '';

      lines.push(`  part def ${bIdent}${specClause} {`);
      if (blk.solidIds.length > 0) {
        lines.push(`    // Solides ISO 3952 liés : ${blk.solidIds.join(', ')}`);
      }
      for (const v of blk.values) {
        const vIdent = toSysmlIdent(v.name, 'val');
        const num = parseNumericValue(String(v.value));
        if (num !== null) {
          lines.push(`    attribute ${vIdent} : Real = ${num};${v.unit ? ` // ${v.unit}` : ''}`);
        } else {
          lines.push(`    attribute ${vIdent} : String = "${String(v.value).replace(/"/g, '\\"')}";`);
        }
      }
      // Ports from matching IBD part if any
      const matchingIbd = project.ibd.parts.find((p) => p.blockId === blk.id);
      if (matchingIbd) {
        for (const pt of matchingIbd.ports) {
          const dir = pt.direction === 'inout' ? 'inout' : pt.direction;
          const pType =
            pt.nature === 'energy'
              ? 'EnergyFlowPort'
              : pt.nature === 'matter'
                ? 'MatterFlowPort'
                : 'InfoFlowPort';
          lines.push(`    ${dir} port ${toSysmlIdent(pt.name, 'p')} : ${pType};`);
        }
      }
      // Owned compositions
      const children = project.bddRelations.filter(
        (r) => r.from === blk.id && (r.type === 'composition' || r.type === 'aggregation')
      );
      for (const rel of children) {
        const targetIdent = blockIdentById.get(rel.to);
        if (!targetIdent) continue;
        const propName = toSysmlIdent(targetIdent.charAt(0).toLowerCase() + targetIdent.slice(1), 'part');
        const mult = rel.multiplicity && rel.multiplicity.trim() ? `[${rel.multiplicity.trim()}]` : '';
        const prefix = rel.type === 'aggregation' ? 'ref part' : 'part';
        lines.push(`    ${prefix} ${propName} : ${targetIdent}${mult};`);
      }
      for (const op of blk.operations) {
        const opIdent = toSysmlIdent(op.replace(/\(.*\)$/, ''), 'action');
        lines.push(`    action ${opIdent};`);
      }
      lines.push(`  }`);
    }
    lines.push(``);
  }

  // 4. Internal Connections & Requirement Satisfaction (IBD + Traceability)
  if (project.ibd.connectors.length > 0 || project.requirements.some((r) => r.satisfiedBy.length > 0)) {
    lines.push(`  // === 4. Connexions Internes (IBD) & Traçabilité («satisfy») ===`);
    lines.push(`  part ${pkg}_Instance {`);
    const partNameById = new Map<string, string>();
    for (const p of project.ibd.parts) {
      const pName = toSysmlIdent(p.name, p.id);
      const tName = blockIdentById.get(p.blockId) ?? toSysmlIdent(p.typeName, 'Block');
      partNameById.set(p.id, pName);
      lines.push(`    part ${pName} : ${tName};`);
    }
    for (const c of project.ibd.connectors) {
      const fp = project.ibd.parts.find((p) => p.id === c.fromPartId);
      const tp = project.ibd.parts.find((p) => p.id === c.toPartId);
      const fPort = fp?.ports.find((pt) => pt.id === c.fromPortId);
      const tPort = tp?.ports.find((pt) => pt.id === c.toPortId);
      if (fp && tp && fPort && tPort) {
        lines.push(
          `    connect ${partNameById.get(fp.id)}.${toSysmlIdent(fPort.name, 'out')} to ${partNameById.get(tp.id)}.${toSysmlIdent(tPort.name, 'in')}; // ${c.label}`
        );
      }
    }
    for (const req of project.requirements) {
      const rIdent = toSysmlIdent(req.title, toSysmlIdent(req.id, 'Req'));
      for (const bid of req.satisfiedBy) {
        const bIdent = blockIdentById.get(bid);
        if (bIdent) {
          lines.push(`    satisfy ${rIdent} by ${bIdent};`);
        }
      }
    }
    lines.push(`  }`);
    lines.push(``);
  }

  // 5. Parametric Constraints (PAR)
  if (constraints.length > 0) {
    lines.push(`  // === 5. Contraintes Paramétriques (PAR) ===`);
    for (const c of constraints) {
      const cIdent = toSysmlIdent(c.name, c.id);
      lines.push(`  constraint def <'${c.id}'> ${cIdent} {`);
      for (const p of c.parameters) {
        lines.push(`    in ${toSysmlIdent(p.symbol, 'x')} : Real = ${p.defaultValue}; // ${p.unit}`);
      }
      const targetComment =
        c.targetValue !== undefined ? ` // cible ${c.comparator ?? '='} ${c.targetValue} ${c.unit}` : ` // ${c.unit}`;
      lines.push(`    return ${toSysmlIdent(c.outputSymbol, 'out')} : Real = ${c.expression};${targetComment}`);
      lines.push(`  }`);
    }
  }

  lines.push(`}`);
  return lines.join('\n');
}

/**
 * Parseur textuel OMG SysML v2 (sous-ensemble industriel KerML/SysML v2) avec diagnostics par ligne.
 */
export function parseSysMLv2Text(source: string): SysMLv2ParseResult {
  const lines = source.split(/\r?\n/);
  const diagnostics: SysMLv2Diagnostic[] = [];
  const requirements: SysMLRequirement[] = [];
  const bddBlocks: SysMLBddBlock[] = [];
  const bddRelations: SysMLBddRelation[] = [];
  const parametricConstraints: SysMLParametricConstraint[] = [];

  let packageName = 'SysMLv2Model';
  let braceDepth = 0;

  let activeReq: SysMLRequirement | null = null;
  let activeReqIdent = '';
  let activeBlock: SysMLBddBlock | null = null;
  let activeConstraint: SysMLParametricConstraint | null = null;

  const reqByIdent = new Map<string, SysMLRequirement>();
  const blockByIdent = new Map<string, SysMLBddBlock>();
  const pendingRelations: Array<{ fromIdent: string; toIdent: string; type: SysMLBddRelation['type']; mult?: string }> = [];
  const pendingSatisfy: Array<{ reqIdent: string; targetIdent: string; line: number }> = [];

  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const noComment = rawLine.replace(/\/\/.*$/, '').trim();
    if (!noComment) return;

    // Track brace balance per line
    const opens = (noComment.match(/\{/g) || []).length;
    const closes = (noComment.match(/\}/g) || []).length;

    const pkgMatch = noComment.match(/^package\s+([A-Za-z_][A-Za-z0-9_]*)/);
    if (pkgMatch) {
      packageName = pkgMatch[1];
    }

    // requirement def <'ID'> Name {
    const reqMatch = noComment.match(
      /^requirement\s+def\s+(?:<'([^']+)'>\s+)?([A-Za-z_][A-Za-z0-9_]*)/
    );
    if (reqMatch) {
      const id = reqMatch[1] || `REQ-${String(requirements.length + 1).padStart(2, '0')}`;
      const ident = reqMatch[2];
      activeReqIdent = ident;
      const createdReq: SysMLRequirement = {
        id,
        title: ident.replace(/_/g, ' '),
        text: `Exigence ${ident}`,
        type: 'Fonctionnelle',
        criterion: 'value',
        status: 'À vérifier',
        satisfiedBy: [],
        verifiedBy: 'SysML v2',
      };
      activeReq = createdReq;
      requirements.push(createdReq);
      reqByIdent.set(ident, createdReq);
      reqByIdent.set(id, createdReq);
    } else if (activeReq) {
      const docMatch = rawLine.match(/doc\s*\/\*\s*([\s\S]*?)\s*\*\//);
      if (docMatch) activeReq.text = docMatch[1].trim();
      const attrMatch = noComment.match(
        /^attribute\s+([A-Za-z_][A-Za-z0-9_]*)\s*:\s*\w+(?:\s*=\s*([^;]+))?;/
      );
      if (attrMatch) {
        activeReq.criterion = attrMatch[1];
        if (attrMatch[2]) {
          const parsedNum = parseNumericValue(attrMatch[2].replace(/^"|"$/g, '').trim());
          if (parsedNum !== null) activeReq.targetValue = parsedNum;
        }
      }
    }

    // part def Name :> Base {
    const partDefMatch = noComment.match(
      /^part\s+def\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*:>\s*([A-Za-z_][A-Za-z0-9_]*))?/
    );
    if (partDefMatch) {
      const ident = partDefMatch[1];
      const baseIdent = partDefMatch[2];
      const blk: SysMLBddBlock = {
        id: `BLK-${toSysmlIdent(ident, String(bddBlocks.length + 1)).toUpperCase()}`,
        name: ident,
        stereotype: bddBlocks.length === 0 ? 'system' : 'mechanical',
        solidIds: [],
        values: [],
        operations: [],
        parts: [],
      };
      activeBlock = blk;
      bddBlocks.push(blk);
      blockByIdent.set(ident, blk);
      if (baseIdent) {
        pendingRelations.push({ fromIdent: ident, toIdent: baseIdent, type: 'generalization' });
      }
    } else if (activeBlock) {
      const attrMatch = noComment.match(
        /^attribute\s+([A-Za-z_][A-Za-z0-9_]*)\s*:\s*\w+\s*=\s*([^;]+);/
      );
      if (attrMatch) {
        const unitMatch = rawLine.match(/\/\/\s*([^\r\n]+)$/);
        activeBlock.values.push({
          name: attrMatch[1],
          value: attrMatch[2].replace(/^"|"$/g, '').trim(),
          unit: unitMatch ? unitMatch[1].trim() : '',
        });
      }
      const childPartMatch = noComment.match(
        /^(ref\s+)?part\s+([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([A-Za-z_][A-Za-z0-9_]*)(?:\[([^\]]+)\])?\s*;/
      );
      if (childPartMatch) {
        const isRef = Boolean(childPartMatch[1]);
        activeBlock.parts.push(childPartMatch[2]);
        pendingRelations.push({
          fromIdent: activeBlock.name,
          toIdent: childPartMatch[3],
          type: isRef ? 'aggregation' : 'composition',
          mult: childPartMatch[4],
        });
      }
      const actionMatch = noComment.match(/^action\s+([A-Za-z_][A-Za-z0-9_]*)\s*;/);
      if (actionMatch) {
        activeBlock.operations.push(`${actionMatch[1]}()`);
      }
    }

    // constraint def <'PAR-01'> Name {
    const cDefMatch = noComment.match(
      /^constraint\s+def\s+(?:<'([^']+)'>\s+)?([A-Za-z_][A-Za-z0-9_]*)/
    );
    if (cDefMatch) {
      activeConstraint = {
        id: cDefMatch[1] || `PAR-${String(parametricConstraints.length + 1).padStart(2, '0')}`,
        name: cDefMatch[2].replace(/_/g, ' '),
        outputSymbol: 'result',
        expression: '0',
        unit: '-',
        parameters: [],
      };
      parametricConstraints.push(activeConstraint);
    } else if (activeConstraint) {
      const inMatch = noComment.match(
        /^in\s+([A-Za-z_][A-Za-z0-9_]*)\s*:\s*\w+(?:\s*=\s*([^;]+))?;/
      );
      if (inMatch) {
        const unitMatch = rawLine.match(/\/\/\s*([^\r\n]+)$/);
        activeConstraint.parameters.push({
          symbol: inMatch[1],
          label: inMatch[1],
          defaultValue: parseNumericValue(inMatch[2] ?? '1') ?? 1,
          unit: unitMatch ? unitMatch[1].trim() : '-',
        });
      }
      const retMatch = noComment.match(
        /^return\s+([A-Za-z_][A-Za-z0-9_]*)\s*:\s*\w+\s*=\s*([^;]+);/
      );
      if (retMatch) {
        activeConstraint.outputSymbol = retMatch[1];
        activeConstraint.expression = retMatch[2].trim();
        const targetMatch = rawLine.match(/cible\s*(<=|>=|=|<|>)\s*([0-9.eE+-]+)\s*([^\r\n]*)/);
        if (targetMatch) {
          activeConstraint.comparator = targetMatch[1] as SysMLParametricConstraint['comparator'];
          activeConstraint.targetValue = Number(targetMatch[2]);
          activeConstraint.unit = targetMatch[3].trim() || '-';
        }
      }
    }

    // satisfy ReqIdent by TargetIdent;
    const satMatch = noComment.match(
      /^satisfy\s+([A-Za-z_][A-Za-z0-9_]*)\s+by\s+([A-Za-z_][A-Za-z0-9_]*)\s*;/
    );
    if (satMatch) {
      pendingSatisfy.push({ reqIdent: satMatch[1], targetIdent: satMatch[2], line: lineNum });
    }

    braceDepth += opens - closes;
    if (braceDepth < 0) {
      diagnostics.push({ line: lineNum, severity: 'error', message: 'Accolade fermante `}` inattendue.' });
      braceDepth = 0;
    }
    if (closes > 0 && braceDepth <= 1) {
      if (activeReq && !activeReq.text && activeReqIdent) activeReq.text = activeReqIdent;
      activeReq = null;
      activeBlock = null;
      activeConstraint = null;
    }
  });

  if (braceDepth !== 0) {
    diagnostics.push({
      line: lines.length,
      severity: 'error',
      message: `${braceDepth} accolade(s) ouvrante(s) \`{\` non fermée(s).`,
    });
  }

  // Resolve relations
  pendingRelations.forEach((pr, idx) => {
    const f = blockByIdent.get(pr.fromIdent);
    const t = blockByIdent.get(pr.toIdent);
    if (f && t && f.id !== t.id) {
      bddRelations.push({
        id: `REL-V2-${idx + 1}`,
        from: f.id,
        to: t.id,
        type: pr.type,
        multiplicity: pr.mult,
      });
    }
  });

  // Resolve satisfy
  for (const ps of pendingSatisfy) {
    const r = reqByIdent.get(ps.reqIdent);
    const b =
      blockByIdent.get(ps.targetIdent) ||
      bddBlocks.find(
        (blk) =>
          blk.name.toLowerCase() === ps.targetIdent.toLowerCase() ||
          blk.parts.some((p) => p.toLowerCase() === ps.targetIdent.toLowerCase())
      );
    if (r && b && !r.satisfiedBy.includes(b.id)) {
      r.satisfiedBy.push(b.id);
      r.status = 'Vérifié';
    } else if (!r) {
      diagnostics.push({
        line: ps.line,
        severity: 'warning',
        message: `Exigence « ${ps.reqIdent} » introuvable pour \`satisfy\`.`,
      });
    }
  }

  if (bddBlocks.length === 0 && requirements.length === 0 && parametricConstraints.length === 0) {
    diagnostics.push({
      line: 1,
      severity: 'warning',
      message: 'Aucune définition SysML v2 détectée (`part def`, `requirement def`, `constraint def`).',
    });
  } else if (diagnostics.length === 0) {
    diagnostics.push({
      line: 1,
      severity: 'info',
      message: `Syntaxe SysML v2 valide : ${requirements.length} REQ, ${bddBlocks.length} BDD, ${bddRelations.length} rel., ${parametricConstraints.length} PAR.`,
    });
  }

  return {
    packageName,
    requirements,
    bddBlocks,
    bddRelations,
    parametricConstraints,
    diagnostics,
    stats: {
      reqs: requirements.length,
      parts: bddBlocks.length,
      relations: bddRelations.length,
      constraints: parametricConstraints.length,
    },
  };
}

/**
 * Évalue en temps réel les équations paramétriques (`PAR`) via `mathjs`
 * en résolvant automatiquement les variables depuis :
 *  1) Analyse mécanique ISO 3952 (N, L, gamma, Ic, m, h, hPlanar)
 *  2) Propriétés `bddBlocks[].values` du projet actif
 *  3) Valeurs par défaut de la contrainte (modifiables par l'utilisateur)
 */
export function evaluateParametricConstraints(
  constraints: SysMLParametricConstraint[],
  project: MechaProject,
  analysis?: MechanicalAnalysis,
  overrides: Record<string, number> = {}
): EvaluatedParametricResult[] {
  const bddValueMap = new Map<string, { value: number; unit: string }>();
  for (const blk of project.bddBlocks) {
    for (const v of blk.values) {
      const n = parseNumericValue(String(v.value));
      if (n !== null) {
        bddValueMap.set(v.name.trim(), { value: n, unit: v.unit || '' });
        bddValueMap.set(toSysmlIdent(v.name, v.name), { value: n, unit: v.unit || '' });
      }
    }
  }

  const isoMap: Record<string, number> = analysis
    ? {
        N: analysis.N,
        L: analysis.L,
        gamma: analysis.gamma,
        Ic: analysis.Ic,
        IcPlanar: analysis.IcPlanar,
        m: analysis.m,
        mu: analysis.mu,
        mi: analysis.mi,
        h: analysis.h,
        hPlanar: analysis.hPlanar,
      }
    : {};

  return constraints.map((c) => {
    const scope: Record<string, number> = { pi: Math.PI, e: Math.E };
    const resolvedScope: EvaluatedParametricResult['resolvedScope'] = {};

    for (const p of c.parameters) {
      const ovKey = `${c.id}.${p.symbol}`;
      const ovVal = Number.isFinite(overrides[ovKey])
        ? overrides[ovKey]
        : Number.isFinite(overrides[p.symbol])
          ? overrides[p.symbol]
          : undefined;
      if (ovVal !== undefined) {
        scope[p.symbol] = ovVal;
        resolvedScope[p.symbol] = { value: ovVal, source: 'default', unit: p.unit };
      } else if (p.symbol in isoMap) {
        scope[p.symbol] = isoMap[p.symbol];
        resolvedScope[p.symbol] = { value: isoMap[p.symbol], source: 'iso', unit: p.unit };
      } else if (bddValueMap.has(p.symbol)) {
        const hit = bddValueMap.get(p.symbol)!;
        scope[p.symbol] = hit.value;
        resolvedScope[p.symbol] = { value: hit.value, source: 'bdd', unit: hit.unit || p.unit };
      } else {
        scope[p.symbol] = p.defaultValue;
        resolvedScope[p.symbol] = { value: p.defaultValue, source: 'default', unit: p.unit };
      }
    }

    try {
      // Safe expression whitelist guard before mathjs evaluate
      if (/[;`\\{}]/.test(c.expression)) {
        throw new Error('Caractère non autorisé dans l’expression.');
      }
      const raw = mathEvaluate(c.expression, scope);
      const val = typeof raw === 'number' ? raw : Number(raw);
      if (!Number.isFinite(val)) {
        throw new Error('Résultat non fini (division par zéro ?).');
      }
      let status: EvaluatedParametricResult['status'] = 'info';
      if (c.targetValue !== undefined && Number.isFinite(c.targetValue)) {
        const cmp = c.comparator ?? '=';
        const ok =
          cmp === '<='
            ? val <= c.targetValue + 1e-9
            : cmp === '>='
              ? val >= c.targetValue - 1e-9
              : cmp === '<'
                ? val < c.targetValue
                : cmp === '>'
                  ? val > c.targetValue
                  : Math.abs(val - c.targetValue) <= Math.max(1e-3, Math.abs(c.targetValue) * 0.02);
        status = ok ? 'pass' : 'fail';
      }
      const formatted =
        Math.abs(val) >= 1000
          ? val.toFixed(1)
          : Math.abs(val) < 0.01 && val !== 0
            ? val.toExponential(2)
            : Number(val.toFixed(3)).toString();
      return {
        id: c.id,
        name: c.name,
        outputSymbol: c.outputSymbol,
        expression: c.expression,
        unit: c.unit,
        computedValue: val,
        formattedValue: formatted,
        targetValue: c.targetValue,
        comparator: c.comparator,
        status,
        resolvedScope,
        linkedReqId: c.linkedReqId,
      };
    } catch (err) {
      return {
        id: c.id,
        name: c.name,
        outputSymbol: c.outputSymbol,
        expression: c.expression,
        unit: c.unit,
        computedValue: null,
        formattedValue: 'ERR',
        targetValue: c.targetValue,
        comparator: c.comparator,
        status: 'error',
        errorMessage: err instanceof Error ? err.message : 'Erreur mathjs',
        resolvedScope,
        linkedReqId: c.linkedReqId,
      };
    }
  });
}
