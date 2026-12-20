/**
 * ============================================================================
 * SI-STUDIO V14 — UNIVERSAL RIGHT INSPECTOR & REAL-TIME PARAMETRIC SIMULATOR
 * 320px Cockpit Panel:
 *  1. Live editing of ANY selected node or edge across REQ, BDD, IBD, STM, SEQ, UC, ACT
 *  2. Color swatches, cardinalities, guards, stereotypes, ISO 3952 solid link chips
 *  3. Interactive Parametric Sliders (`PARAMÈTRES 'VALUES' — IMPACT TEMPS RÉEL`):
 *     moving a slider updates the BDD block value, recalculates all `mathjs`
 *     ConstraintBlocks, re-verifies linked REQ thresholds (Vérifié vs Hors tolérance),
 *     AND syncs numeric parameters with `project.kinematics.dimensions`!
 * Développement de RYAD YAZIDI
 * ============================================================================
 */

import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  PanelRightClose,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type {
  BddRelationType,
  BlockStereotype,
  ChainRole,
  FlowNature,
  MechanicalAnalysis,
  MechaProject,
  ReqType,
  SysMLIbdPort,
} from '../../types/mecha';
import {
  SYSML_COLOR_SWATCHES,
  SYSML_DIAGRAM_META,
  type SysmlDiagramTab,
} from './sysmlPaletteCatalog';
import {
  computeLiveRequirementStatus,
  evaluateAllSysMLConstraints,
  type ReqLinkKind,
  type ReqPriority,
  type SysMLProjectWorkspaceData,
  type SysMLSelection,
} from './useSysMLStore';
import type {
  SeqFragmentKind,
  SeqMessageKind,
  UcRelationKind,
} from '../../sysml/sysmlExtendedTypes';

interface SysMLRightInspectorProps {
  diagram: SysmlDiagramTab;
  project: MechaProject;
  analysis: MechanicalAnalysis;
  workspace: SysMLProjectWorkspaceData;
  selection: SysMLSelection;
  lightMode?: boolean;
  onUpdateProject: (updater: (prev: MechaProject) => MechaProject) => void;
  onUpdateWorkspace: (updater: (prev: SysMLProjectWorkspaceData) => SysMLProjectWorkspaceData) => void;
  onClearSelection: () => void;
  onDeleteSelected: () => void;
  onCollapse: () => void;
  onNotify: (msg: string) => void;
}

const FieldLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <label className="mb-1 block font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-60">
    {children}
  </label>
);

const ColorRow: React.FC<{ value?: string; onChange: (c: string) => void }> = ({ value, onChange }) => (
  <div className="flex flex-wrap items-center gap-1.5">
    {SYSML_COLOR_SWATCHES.map((c) => (
      <button
        key={c}
        type="button"
        onClick={() => onChange(c)}
        style={{ backgroundColor: c }}
        className={`h-5 w-5 rounded-full border-2 transition hover:scale-110 cursor-pointer ${
          value?.toLowerCase() === c.toLowerCase() ? 'border-white ring-2 ring-cyan-400/50' : 'border-transparent'
        }`}
        title={c}
      />
    ))}
  </div>
);

export const SysMLRightInspector: React.FC<SysMLRightInspectorProps> = ({
  diagram,
  project,
  analysis,
  workspace,
  selection,
  lightMode = false,
  onUpdateProject,
  onUpdateWorkspace,
  onDeleteSelected,
  onCollapse,
  onNotify,
}) => {
  const inputCls = lightMode
    ? 'w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 outline-none focus:border-cyan-600'
    : 'w-full rounded-md border border-white/12 bg-black/45 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-400/70';

  const evalResults = useMemo(
    () => evaluateAllSysMLConstraints(project, analysis, workspace),
    [project, analysis, workspace]
  );

  // Sync a numeric BDD block parameter slider live into BDD + paramOverrides + REQ status + kinematics.dimensions
  const handleSlideBlockValue = (blockId: string, valIdx: number, name: string, num: number) => {
    const clean = Number(num.toFixed(3));
    onUpdateProject((p) => {
      const nextDims = { ...(p.kinematics.dimensions ?? {}) };
      if (name in nextDims || /^(L\d|r\d|course|rayon|p|pas|module)/i.test(name)) {
        nextDims[name] = clean;
      }
      const nextBlocks = p.bddBlocks.map((b) =>
        b.id !== blockId
          ? b
          : {
              ...b,
              values: b.values.map((v, i) => (i === valIdx ? { ...v, value: clean } : v)),
            }
      );
      return {
        ...p,
        updatedAt: new Date().toISOString(),
        bddBlocks: nextBlocks,
        kinematics: { ...p.kinematics, dimensions: nextDims },
      };
    });
    onUpdateWorkspace((w) => ({
      ...w,
      paramOverrides: { ...w.paramOverrides, [name]: clean },
    }));
  };

  // Compute all numeric BDD variables across the entire model for the real-time slider panel
  const allNumericValues = useMemo(() => {
    const out: Array<{ blockId: string; blockName: string; idx: number; name: string; value: number; unit: string }> = [];
    for (const blk of project.bddBlocks) {
      blk.values.forEach((v, idx) => {
        const n = Number(String(v.value).replace(',', '.'));
        if (Number.isFinite(n)) {
          out.push({ blockId: blk.id, blockName: blk.name, idx, name: v.name, value: n, unit: v.unit || '' });
        }
      });
    }
    return out;
  }, [project.bddBlocks]);

  const hasSel = selection.diagram === diagram && selection.kind !== 'none' && Boolean(selection.id);
  const meta = SYSML_DIAGRAM_META[diagram];

  /* ── Render Contextual Editor for Selected Element ── */
  const renderSelectedEditor = () => {
    if (!hasSel || !selection.id) return null;
    const id = selection.id;

    /* ── REQ ── */
    if (diagram === 'req') {
      if (selection.kind === 'edge') {
        const lnk = workspace.reqLinks.find((l) => l.id === id);
        if (!lnk) return null;
        return (
          <div className="space-y-3">
            <div className="font-mono text-[10px] font-bold text-sky-300">LIEN D’EXIGENCE</div>
            <div>
              <FieldLabel>Type de relation</FieldLabel>
              <select
                value={lnk.kind}
                onChange={(e) =>
                  onUpdateWorkspace((w) => ({
                    ...w,
                    reqLinks: w.reqLinks.map((x) =>
                      x.id === id ? { ...x, kind: e.target.value as ReqLinkKind } : x
                    ),
                  }))
                }
                className={inputCls}
              >
                <option value="deriveReqt">«deriveReqt»</option>
                <option value="satisfy">«satisfy»</option>
                <option value="verify">«verify»</option>
                <option value="refine">«refine»</option>
                <option value="containment">Containment (⊕)</option>
              </select>
            </div>
            <div>
              <FieldLabel>Étiquette personnalisée</FieldLabel>
              <input
                value={lnk.label ?? ''}
                placeholder={`«${lnk.kind}»`}
                onChange={(e) =>
                  onUpdateWorkspace((w) => ({
                    ...w,
                    reqLinks: w.reqLinks.map((x) => (x.id === id ? { ...x, label: e.target.value } : x)),
                  }))
                }
                className={inputCls}
              />
            </div>
          </div>
        );
      }

      if (selection.nodeSubKind === 'testCase') {
        const tc = workspace.testCases.find((t) => t.id === id);
        if (!tc) return null;
        return (
          <div className="space-y-3">
            <div className="font-mono text-[10px] font-bold text-violet-300">«testCase» · {tc.id}</div>
            <div>
              <FieldLabel>Nom du cas de test</FieldLabel>
              <input
                value={tc.name}
                onChange={(e) =>
                  onUpdateWorkspace((w) => ({
                    ...w,
                    testCases: w.testCases.map((x) => (x.id === id ? { ...x, name: e.target.value } : x)),
                  }))
                }
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <FieldLabel>Méthode</FieldLabel>
                <select
                  value={tc.method}
                  onChange={(e) =>
                    onUpdateWorkspace((w) => ({
                      ...w,
                      testCases: w.testCases.map((x) =>
                        x.id === id ? { ...x, method: e.target.value as typeof tc.method } : x
                      ),
                    }))
                  }
                  className={inputCls}
                >
                  <option value="Simulation">Simulation</option>
                  <option value="Essai banc">Essai banc</option>
                  <option value="Calcul analytique">Calcul analytique</option>
                  <option value="Inspection">Inspection</option>
                </select>
              </div>
              <div>
                <FieldLabel>Verdict</FieldLabel>
                <select
                  value={tc.verdict}
                  onChange={(e) =>
                    onUpdateWorkspace((w) => ({
                      ...w,
                      testCases: w.testCases.map((x) =>
                        x.id === id ? { ...x, verdict: e.target.value as typeof tc.verdict } : x
                      ),
                    }))
                  }
                  className={inputCls}
                >
                  <option value="En attente">En attente</option>
                  <option value="Pass">Pass</option>
                  <option value="Fail">Fail</option>
                </select>
              </div>
            </div>
            <div>
              <FieldLabel>Protocole / Notes</FieldLabel>
              <textarea
                rows={3}
                value={tc.description}
                onChange={(e) =>
                  onUpdateWorkspace((w) => ({
                    ...w,
                    testCases: w.testCases.map((x) => (x.id === id ? { ...x, description: e.target.value } : x)),
                  }))
                }
                className={inputCls}
              />
            </div>
            <div>
              <FieldLabel>Couleur</FieldLabel>
              <ColorRow
                value={tc.color}
                onChange={(color) =>
                  onUpdateWorkspace((w) => ({
                    ...w,
                    testCases: w.testCases.map((x) => (x.id === id ? { ...x, color } : x)),
                  }))
                }
              />
            </div>
          </div>
        );
      }

      const req = project.requirements.find((r) => r.id === id);
      if (!req) return null;
      const live = computeLiveRequirementStatus(req, project, analysis, workspace, evalResults);
      const patchReq = (patch: Partial<typeof req>) =>
        onUpdateProject((p) => ({
          ...p,
          requirements: p.requirements.map((r) => (r.id === id ? { ...r, ...patch } : r)),
        }));

      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold text-sky-300">«requirement»</span>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                live.status === 'Vérifié'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : live.status === 'Non conforme'
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'bg-amber-500/20 text-amber-200'
              }`}
            >
              {live.status === 'À vérifier' ? 'Non couvert' : live.status}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <FieldLabel>ID</FieldLabel>
              <input value={req.id} readOnly className={`${inputCls} opacity-75 font-mono`} />
            </div>
            <div>
              <FieldLabel>Priorité</FieldLabel>
              <select
                value={workspace.reqPriorities[req.id] ?? 'Haute'}
                onChange={(e) =>
                  onUpdateWorkspace((w) => ({
                    ...w,
                    reqPriorities: { ...w.reqPriorities, [req.id]: e.target.value as ReqPriority },
                  }))
                }
                className={inputCls}
              >
                <option value="Haute">Haute</option>
                <option value="Moyenne">Moyenne</option>
                <option value="Basse">Basse</option>
              </select>
            </div>
          </div>
          <div>
            <FieldLabel>Titre</FieldLabel>
            <input value={req.title} onChange={(e) => patchReq({ title: e.target.value })} className={inputCls} />
          </div>
          <div>
            <FieldLabel>Catégorie</FieldLabel>
            <select
              value={req.type}
              onChange={(e) => patchReq({ type: e.target.value as ReqType })}
              className={inputCls}
            >
              <option value="Fonctionnelle">Fonctionnelle</option>
              <option value="Performance">Performance</option>
              <option value="Contrainte">Contrainte / TIPE</option>
              <option value="Sécurité">Sécurité</option>
            </select>
          </div>
          <div>
            <FieldLabel>Texte normatif</FieldLabel>
            <textarea
              rows={3}
              value={req.text}
              onChange={(e) => patchReq({ text: e.target.value })}
              placeholder="Le système doit..."
              className={inputCls}
            />
          </div>
          <div className="rounded-lg border border-white/10 bg-black/25 p-2.5 space-y-2">
            <div className="font-mono text-[9px] font-bold uppercase text-cyan-300">
              Critère mesurable (auto-vérifié)
            </div>
            <input
              value={req.criterion}
              placeholder="ex: m, h, course_poussoir, couple_max"
              onChange={(e) => patchReq({ criterion: e.target.value, linkedValueKey: e.target.value.split(/[\s<>=]/)[0] })}
              className={`${inputCls} font-mono`}
            />
            <div className="grid grid-cols-3 gap-1.5">
              <select
                value={req.comparator ?? '>='}
                onChange={(e) => patchReq({ comparator: e.target.value as typeof req.comparator })}
                className={`${inputCls} font-mono`}
              >
                <option value=">=">&ge;</option>
                <option value="<=">&le;</option>
                <option value="==">==</option>
              </select>
              <input
                type="number"
                step="any"
                value={req.targetValue ?? ''}
                placeholder="cible"
                onChange={(e) =>
                  patchReq({ targetValue: e.target.value === '' ? undefined : Number(e.target.value) })
                }
                className={`${inputCls} font-mono`}
              />
              <input
                value={req.unit ?? ''}
                placeholder="unité"
                onChange={(e) => patchReq({ unit: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div className="font-mono text-[9.5px] opacity-75">{live.reason}</div>
          </div>

          {/* Direct <<satisfy>> link checkboxes to BDD blocks */}
          {project.bddBlocks.length > 0 && (
            <div>
              <FieldLabel>Blocs BDD «satisfy»</FieldLabel>
              <div className="flex flex-wrap gap-1">
                {project.bddBlocks.map((b) => {
                  const active = req.satisfiedBy.includes(b.id);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() =>
                        patchReq({
                          satisfiedBy: active
                            ? req.satisfiedBy.filter((x) => x !== b.id)
                            : [...req.satisfiedBy, b.id],
                        })
                      }
                      className={`rounded-md border px-2 py-0.5 font-mono text-[9.5px] transition cursor-pointer ${
                        active
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                          : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {b.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <FieldLabel>Couleur</FieldLabel>
            <ColorRow
              value={workspace.reqColors[req.id]}
              onChange={(c) =>
                onUpdateWorkspace((w) => ({ ...w, reqColors: { ...w.reqColors, [req.id]: c } }))
              }
            />
          </div>
        </div>
      );
    }

    /* ── BDD ── */
    if (diagram === 'bdd') {
      if (selection.kind === 'edge') {
        const rel = project.bddRelations.find((r) => r.id === id);
        if (!rel) return null;
        const card = workspace.bddCardinalities[id] ?? {};
        return (
          <div className="space-y-3">
            <div className="font-mono text-[10px] font-bold text-[#00F5D4]">RELATION BDD</div>
            <div>
              <FieldLabel>Type</FieldLabel>
              <select
                value={rel.type}
                onChange={(e) =>
                  onUpdateProject((p) => ({
                    ...p,
                    bddRelations: p.bddRelations.map((r) =>
                      r.id === id ? { ...r, type: e.target.value as BddRelationType } : r
                    ),
                  }))
                }
                className={inputCls}
              >
                <option value="composition">Composition (◆)</option>
                <option value="aggregation">Agrégation (◇)</option>
                <option value="generalization">Généralisation (▷)</option>
                <option value="association">Association (→)</option>
              </select>
            </div>
            <div>
              <FieldLabel>Étiquette</FieldLabel>
              <input
                value={rel.label ?? ''}
                onChange={(e) =>
                  onUpdateProject((p) => ({
                    ...p,
                    bddRelations: p.bddRelations.map((r) => (r.id === id ? { ...r, label: e.target.value } : r)),
                  }))
                }
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <FieldLabel>Card. source</FieldLabel>
                <input
                  value={card.sourceMult ?? ''}
                  placeholder="1"
                  onChange={(e) =>
                    onUpdateWorkspace((w) => ({
                      ...w,
                      bddCardinalities: { ...w.bddCardinalities, [id]: { ...card, sourceMult: e.target.value } },
                    }))
                  }
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <FieldLabel>Card. cible</FieldLabel>
                <input
                  value={card.targetMult ?? rel.multiplicity ?? ''}
                  placeholder="0..* / 1..*"
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateWorkspace((w) => ({
                      ...w,
                      bddCardinalities: { ...w.bddCardinalities, [id]: { ...card, targetMult: val } },
                    }));
                    onUpdateProject((p) => ({
                      ...p,
                      bddRelations: p.bddRelations.map((r) => (r.id === id ? { ...r, multiplicity: val } : r)),
                    }));
                  }}
                  className={`${inputCls} font-mono`}
                />
              </div>
            </div>
          </div>
        );
      }

      if (selection.nodeSubKind === 'bddExtra') {
        const ex = workspace.bddExtraNodes.find((n) => n.id === id);
        if (!ex) return null;
        const patchEx = (patch: Partial<typeof ex>) =>
          onUpdateWorkspace((w) => ({
            ...w,
            bddExtraNodes: w.bddExtraNodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
          }));
        const ev = ex.kind === 'constraintBlock' ? evalResults.find((e) => e.id === ex.id) : undefined;
        return (
          <div className="space-y-3">
            <div className="font-mono text-[10px] font-bold text-violet-300">«{ex.kind}»</div>
            <div>
              <FieldLabel>Nom</FieldLabel>
              <input value={ex.name} onChange={(e) => patchEx({ name: e.target.value })} className={inputCls} />
            </div>
            {ex.kind === 'constraintBlock' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <FieldLabel>Sortie</FieldLabel>
                    <input
                      value={ex.outputSymbol ?? 'y'}
                      onChange={(e) => patchEx({ outputSymbol: e.target.value })}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <FieldLabel>Unité</FieldLabel>
                    <input
                      value={ex.unit ?? ''}
                      onChange={(e) => patchEx({ unit: e.target.value })}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                </div>
                <div>
                  <FieldLabel>Équation mathjs</FieldLabel>
                  <input
                    value={ex.expression ?? ''}
                    placeholder="ex: couple_max * vitesse_rotation"
                    onChange={(e) => patchEx({ expression: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <FieldLabel>Comparateur</FieldLabel>
                    <select
                      value={ex.comparator ?? '<='}
                      onChange={(e) => patchEx({ comparator: e.target.value as typeof ex.comparator })}
                      className={`${inputCls} font-mono`}
                    >
                      <option value="<=">&le;</option>
                      <option value=">=">&ge;</option>
                      <option value="=">=</option>
                    </select>
                  </div>
                  <div>
                    <FieldLabel>Seuil cible</FieldLabel>
                    <input
                      type="number"
                      step="any"
                      value={ex.targetValue ?? ''}
                      onChange={(e) =>
                        patchEx({ targetValue: e.target.value === '' ? undefined : Number(e.target.value) })
                      }
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                </div>
                {project.requirements.length > 0 && (
                  <div>
                    <FieldLabel>Vérifie l’exigence</FieldLabel>
                    <select
                      value={ex.linkedReqId ?? ''}
                      onChange={(e) => patchEx({ linkedReqId: e.target.value || undefined })}
                      className={inputCls}
                    >
                      <option value="">— Aucune —</option>
                      {project.requirements.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.id} · {r.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {ev && (
                  <div className="rounded-lg border border-violet-400/30 bg-violet-500/10 p-2 font-mono text-[10.5px]">
                    Résultat : <strong>{ev.computedValue !== null ? `${ev.formattedValue} ${ev.unit}` : ev.errorMessage}</strong> ({ev.status})
                  </div>
                )}
              </>
            )}
            {ex.kind === 'valueType' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel>Type de base</FieldLabel>
                  <select
                    value={ex.baseType ?? 'Real'}
                    onChange={(e) => patchEx({ baseType: e.target.value as typeof ex.baseType })}
                    className={inputCls}
                  >
                    <option value="Real">Real</option>
                    <option value="Integer">Integer</option>
                    <option value="Boolean">Boolean</option>
                    <option value="String">String</option>
                  </select>
                </div>
                <div>
                  <FieldLabel>Unité SI</FieldLabel>
                  <input value={ex.unit ?? ''} onChange={(e) => patchEx({ unit: e.target.value })} className={`${inputCls} font-mono`} />
                </div>
              </div>
            )}
            {ex.kind === 'interfaceBlock' && (
              <div>
                <FieldLabel>Signaux / flowProperties (1 par ligne)</FieldLabel>
                <textarea
                  rows={4}
                  value={(ex.signals ?? []).join('\n')}
                  onChange={(e) =>
                    patchEx({
                      signals: e.target.value
                        .split('\n')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  className={`${inputCls} font-mono`}
                />
              </div>
            )}
            <div>
              <FieldLabel>Couleur</FieldLabel>
              <ColorRow value={ex.color} onChange={(color) => patchEx({ color })} />
            </div>
          </div>
        );
      }

      const blk = project.bddBlocks.find((b) => b.id === id);
      if (!blk) return null;
      const patchBlk = (patch: Partial<typeof blk>) =>
        onUpdateProject((p) => ({
          ...p,
          bddBlocks: p.bddBlocks.map((b) => (b.id === id ? { ...b, ...patch } : b)),
        }));

      return (
        <div className="space-y-3">
          <div className="font-mono text-[10px] font-bold text-[#00F5D4]">«block» · {blk.id}</div>
          <div>
            <FieldLabel>Nom du bloc</FieldLabel>
            <input value={blk.name} onChange={(e) => patchBlk({ name: e.target.value })} className={inputCls} />
          </div>
          <div>
            <FieldLabel>Stéréotype</FieldLabel>
            <select
              value={blk.stereotype}
              onChange={(e) => patchBlk({ stereotype: e.target.value as BlockStereotype })}
              className={inputCls}
            >
              <option value="system">«system»</option>
              <option value="subsystem">«subsystem»</option>
              <option value="mechanical">«block» (mécanique)</option>
              <option value="actuator">«actuator»</option>
              <option value="sensor">«sensor»</option>
              <option value="controller">«controller»</option>
              <option value="power">«power»</option>
            </select>
          </div>
          <div>
            <FieldLabel>Description</FieldLabel>
            <textarea
              rows={2}
              value={blk.description ?? ''}
              onChange={(e) => patchBlk({ description: e.target.value })}
              className={inputCls}
            />
          </div>

          {/* ISO 3952 Solid Link Chips */}
          {project.solids.length > 0 && (
            <div>
              <FieldLabel>Solides ISO 3952 liés</FieldLabel>
              <div className="flex flex-wrap gap-1">
                {project.solids.map((s) => {
                  const linked = blk.solidIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() =>
                        patchBlk({
                          solidIds: linked
                            ? blk.solidIds.filter((x) => x !== s.id)
                            : [...blk.solidIds, s.id],
                        })
                      }
                      className={`rounded border px-2 py-0.5 font-mono text-[9.5px] transition cursor-pointer ${
                        linked
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                          : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                      }`}
                    >
                      {s.id} · {s.shortName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Values editor with live interactive sliders! */}
          <div className="rounded-lg border border-cyan-400/25 bg-black/25 p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[9px] font-bold uppercase text-[#00F5D4]">
                PARAMÈTRES &apos;VALUES&apos; (SLIDERS)
              </span>
              <button
                type="button"
                onClick={() =>
                  patchBlk({
                    values: [...blk.values, { name: `var_${blk.values.length + 1}`, value: 10, unit: 'mm' }],
                  })
                }
                className="inline-flex items-center gap-0.5 rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[9px] text-cyan-200 hover:bg-cyan-500/30 cursor-pointer"
              >
                <Plus className="h-2.5 w-2.5" /> Val
              </button>
            </div>
            {blk.values.length === 0 ? (
              <div className="font-mono text-[9.5px] italic opacity-50">
                Ajoutez une variable numérique (ex: masse, course_poussoir, couple_max) pour générer son curseur temps réel.
              </div>
            ) : (
              blk.values.map((v, idx) => {
                const num = Number(String(v.value).replace(',', '.'));
                const isNum = Number.isFinite(num);
                const maxBound = isNum ? Math.max(100, Math.ceil(Math.abs(num) * 3)) : 100;
                const minBound = isNum && num < 0 ? Math.floor(num * 2) : 0;
                return (
                  <div key={idx} className="space-y-1 rounded border border-white/[0.08] bg-white/[0.02] p-1.5">
                    <div className="flex items-center gap-1">
                      <input
                        value={v.name}
                        onChange={(e) =>
                          patchBlk({
                            values: blk.values.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)),
                          })
                        }
                        className="w-24 rounded bg-black/40 px-1.5 py-0.5 font-mono text-[10px] outline-none"
                      />
                      <input
                        value={String(v.value)}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const n = Number(raw.replace(',', '.'));
                          if (raw !== '' && Number.isFinite(n)) {
                            handleSlideBlockValue(blk.id, idx, v.name, n);
                          } else {
                            patchBlk({
                              values: blk.values.map((x, i) => (i === idx ? { ...x, value: raw } : x)),
                            });
                          }
                        }}
                        className="w-16 rounded bg-black/40 px-1.5 py-0.5 text-right font-mono text-[10px] text-[#00F5D4] outline-none"
                      />
                      <input
                        value={v.unit}
                        placeholder="u"
                        onChange={(e) =>
                          patchBlk({
                            values: blk.values.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)),
                          })
                        }
                        className="w-12 rounded bg-black/40 px-1 py-0.5 font-mono text-[9.5px] opacity-75 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => patchBlk({ values: blk.values.filter((_, i) => i !== idx) })}
                        className="ml-auto text-rose-300/70 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    {isNum && (
                      <input
                        type="range"
                        min={minBound}
                        max={maxBound}
                        step={maxBound <= 10 ? 0.1 : maxBound <= 100 ? 0.5 : 1}
                        value={num}
                        onChange={(e) =>
                          handleSlideBlockValue(blk.id, idx, v.name, Number(e.target.value))
                        }
                        className="h-1.5 w-full accent-[#00F5D4] cursor-pointer"
                      />
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Operations */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <FieldLabel>Opérations</FieldLabel>
              <button
                type="button"
                onClick={() => patchBlk({ operations: [...blk.operations, `op${blk.operations.length + 1}()`] })}
                className="font-mono text-[9px] text-emerald-300 hover:underline cursor-pointer"
              >
                + Ajouter
              </button>
            </div>
            <textarea
              rows={2}
              value={blk.operations.join('\n')}
              onChange={(e) =>
                patchBlk({
                  operations: e.target.value
                    .split('\n')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              placeholder="animerMecanisme()"
              className={`${inputCls} font-mono`}
            />
          </div>

          <div>
            <FieldLabel>Couleur</FieldLabel>
            <ColorRow
              value={workspace.blockColors[blk.id]}
              onChange={(c) =>
                onUpdateWorkspace((w) => ({ ...w, blockColors: { ...w.blockColors, [blk.id]: c } }))
              }
            />
          </div>
        </div>
      );
    }

    /* ── IBD ── */
    if (diagram === 'ibd') {
      if (selection.kind === 'edge') {
        const c = project.ibd.connectors.find((x) => x.id === id);
        if (!c) return null;
        return (
          <div className="space-y-3">
            <div className="font-mono text-[10px] font-bold text-amber-300">CONNECTEUR FLUX MEI</div>
            <div>
              <FieldLabel>Nature du flux</FieldLabel>
              <select
                value={c.nature}
                onChange={(e) =>
                  onUpdateProject((p) => ({
                    ...p,
                    ibd: {
                      ...p.ibd,
                      connectors: p.ibd.connectors.map((x) =>
                        x.id === id ? { ...x, nature: e.target.value as FlowNature } : x
                      ),
                    },
                  }))
                }
                className={inputCls}
              >
                <option value="matter">Matière (M · #10B981)</option>
                <option value="energy">Énergie (E · #F59E0B)</option>
                <option value="information">Information (I · #00F0FF)</option>
              </select>
            </div>
            <div>
              <FieldLabel>Étiquette / Grandeur</FieldLabel>
              <input
                value={c.label}
                onChange={(e) =>
                  onUpdateProject((p) => ({
                    ...p,
                    ibd: {
                      ...p.ibd,
                      connectors: p.ibd.connectors.map((x) => (x.id === id ? { ...x, label: e.target.value } : x)),
                    },
                  }))
                }
                className={inputCls}
              />
            </div>
            <div>
              <FieldLabel>Débit / Valeur physique</FieldLabel>
              <input
                value={workspace.connectorRates[id] ?? ''}
                placeholder="ex: 24 V · 5 A / 120 W / 100 Hz"
                onChange={(e) =>
                  onUpdateWorkspace((w) => ({
                    ...w,
                    connectorRates: { ...w.connectorRates, [id]: e.target.value },
                  }))
                }
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>
        );
      }

      const pt = project.ibd.parts.find((x) => x.id === id);
      if (!pt) return null;
      const isRef = workspace.referencePartIds.includes(pt.id);
      const patchPt = (patch: Partial<typeof pt>) =>
        onUpdateProject((p) => ({
          ...p,
          ibd: { ...p.ibd, parts: p.ibd.parts.map((x) => (x.id === id ? { ...x, ...patch } : x)) },
        }));

      const addPort = () => {
        const next: SysMLIbdPort = {
          id: `${pt.id}-p${Date.now().toString(36).slice(-3)}`,
          name: `p${pt.ports.length + 1}`,
          kind: 'FlowPort',
          side: pt.ports.length % 2 === 0 ? 'left' : 'right',
          offsetPct: 50,
          direction: pt.ports.length % 2 === 0 ? 'in' : 'out',
          nature: pt.chain === 'information' ? 'information' : 'energy',
        };
        patchPt({ ports: [...pt.ports, next] });
      };

      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold text-amber-300">
              {isRef ? 'REFERENCE PART' : 'PART IBD'}
            </span>
            <label className="inline-flex items-center gap-1 font-mono text-[9.5px] cursor-pointer">
              <input
                type="checkbox"
                checked={isRef}
                onChange={(e) =>
                  onUpdateWorkspace((w) => ({
                    ...w,
                    referencePartIds: e.target.checked
                      ? [...w.referencePartIds, pt.id]
                      : w.referencePartIds.filter((x) => x !== pt.id),
                  }))
                }
              />
              Pointillé
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <FieldLabel>Nom instance</FieldLabel>
              <input value={pt.name} onChange={(e) => patchPt({ name: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
            <div>
              <FieldLabel>TypeBloc</FieldLabel>
              <input value={pt.typeName} onChange={(e) => patchPt({ typeName: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <FieldLabel>Chaîne</FieldLabel>
              <select
                value={pt.chain}
                onChange={(e) => patchPt({ chain: e.target.value as 'energie' | 'information' })}
                className={inputCls}
              >
                <option value="energie">Énergie</option>
                <option value="information">Information</option>
              </select>
            </div>
            <div>
              <FieldLabel>Rôle</FieldLabel>
              <select
                value={pt.chainRole}
                onChange={(e) => patchPt({ chainRole: e.target.value as ChainRole })}
                className={inputCls}
              >
                <option value="alimenter">Alimenter</option>
                <option value="distribuer">Distribuer</option>
                <option value="convertir">Convertir</option>
                <option value="transmettre">Transmettre</option>
                <option value="acquerir">Acquérir</option>
                <option value="traiter">Traiter</option>
                <option value="communiquer">Communiquer</option>
              </select>
            </div>
          </div>

          {/* Dynamic 4-side Ports Manager */}
          <div className="rounded-lg border border-white/10 bg-black/25 p-2 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[9px] font-bold uppercase text-amber-300">
                Ports ({pt.ports.length})
              </span>
              <button
                type="button"
                onClick={addPort}
                className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[9px] text-amber-200 cursor-pointer"
              >
                <Plus className="h-2.5 w-2.5" /> Port
              </button>
            </div>
            {pt.ports.map((po) => (
              <div key={po.id} className="grid grid-cols-[1fr_54px_52px_44px_18px] items-center gap-1 text-[9.5px]">
                <input
                  value={po.name}
                  onChange={(e) =>
                    patchPt({ ports: pt.ports.map((x) => (x.id === po.id ? { ...x, name: e.target.value } : x)) })
                  }
                  className="rounded bg-black/40 px-1 py-0.5 font-mono outline-none"
                />
                <select
                  value={po.side}
                  onChange={(e) =>
                    patchPt({
                      ports: pt.ports.map((x) =>
                        x.id === po.id ? { ...x, side: e.target.value as SysMLIbdPort['side'] } : x
                      ),
                    })
                  }
                  className="rounded bg-black/40 px-0.5 py-0.5 font-mono outline-none"
                >
                  <option value="left">G</option>
                  <option value="right">D</option>
                  <option value="top">H</option>
                  <option value="bottom">B</option>
                </select>
                <select
                  value={po.direction}
                  onChange={(e) =>
                    patchPt({
                      ports: pt.ports.map((x) =>
                        x.id === po.id ? { ...x, direction: e.target.value as SysMLIbdPort['direction'] } : x
                      ),
                    })
                  }
                  className="rounded bg-black/40 px-0.5 py-0.5 font-mono outline-none"
                >
                  <option value="in">IN</option>
                  <option value="out">OUT</option>
                  <option value="inout">IO</option>
                </select>
                <select
                  value={po.nature}
                  onChange={(e) =>
                    patchPt({
                      ports: pt.ports.map((x) =>
                        x.id === po.id ? { ...x, nature: e.target.value as FlowNature } : x
                      ),
                    })
                  }
                  className="rounded bg-black/40 px-0.5 py-0.5 font-mono outline-none"
                >
                  <option value="matter">M</option>
                  <option value="energy">E</option>
                  <option value="information">I</option>
                </select>
                <button
                  type="button"
                  onClick={() => patchPt({ ports: pt.ports.filter((x) => x.id !== po.id) })}
                  className="text-rose-300/80 hover:text-rose-300 cursor-pointer"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <div>
            <FieldLabel>Couleur</FieldLabel>
            <ColorRow
              value={workspace.partColors[pt.id]}
              onChange={(c) =>
                onUpdateWorkspace((w) => ({ ...w, partColors: { ...w.partColors, [pt.id]: c } }))
              }
            />
          </div>
        </div>
      );
    }

    /* ── STM ── */
    if (diagram === 'stm') {
      if (selection.kind === 'edge') {
        const tr = workspace.extended.stm.transitions.find((t) => t.id === id);
        if (!tr) return null;
        const patchTr = (patch: Partial<typeof tr>) =>
          onUpdateWorkspace((w) => ({
            ...w,
            extended: {
              ...w.extended,
              stm: {
                ...w.extended.stm,
                transitions: w.extended.stm.transitions.map((x) => (x.id === id ? { ...x, ...patch } : x)),
              },
            },
          }));
        return (
          <div className="space-y-3">
            <div className="font-mono text-[10px] font-bold text-emerald-300">TRANSITION STM</div>
            <div>
              <FieldLabel>Événement (trigger)</FieldLabel>
              <input value={tr.event} placeholder="btnStart" onChange={(e) => patchTr({ event: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
            <div>
              <FieldLabel>Garde [condition]</FieldLabel>
              <input value={tr.guard} placeholder="q == 0" onChange={(e) => patchTr({ guard: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
            <div>
              <FieldLabel>Action / effet</FieldLabel>
              <input value={tr.action} placeholder="activerMoteur()" onChange={(e) => patchTr({ action: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
          </div>
        );
      }
      const n = workspace.extended.stm.nodes.find((x) => x.id === id);
      if (!n) return null;
      const patchN = (patch: Partial<typeof n>) =>
        onUpdateWorkspace((w) => ({
          ...w,
          extended: {
            ...w.extended,
            stm: {
              ...w.extended.stm,
              nodes: w.extended.stm.nodes.map((x) => (x.id === id ? { ...x, ...patch } : x)),
            },
          },
        }));
      return (
        <div className="space-y-3">
          <div className="font-mono text-[10px] font-bold text-emerald-300">ÉTAT STM · {n.kind}</div>
          <div>
            <FieldLabel>Nom</FieldLabel>
            <input value={n.label} onChange={(e) => patchN({ label: e.target.value })} className={inputCls} />
          </div>
          {(n.kind === 'state' || n.kind === 'composite') && (
            <>
              <div>
                <FieldLabel>entry /</FieldLabel>
                <input value={n.entryAction ?? ''} placeholder="init()" onChange={(e) => patchN({ entryAction: e.target.value })} className={`${inputCls} font-mono`} />
              </div>
              <div>
                <FieldLabel>do /</FieldLabel>
                <input value={n.doActivity ?? ''} placeholder="reguler()" onChange={(e) => patchN({ doActivity: e.target.value })} className={`${inputCls} font-mono`} />
              </div>
              <div>
                <FieldLabel>exit /</FieldLabel>
                <input value={n.exitAction ?? ''} placeholder="couper()" onChange={(e) => patchN({ exitAction: e.target.value })} className={`${inputCls} font-mono`} />
              </div>
            </>
          )}
          <div>
            <FieldLabel>Couleur</FieldLabel>
            <ColorRow value={n.color} onChange={(color) => patchN({ color })} />
          </div>
        </div>
      );
    }

    /* ── SEQ ── */
    if (diagram === 'seq') {
      if (selection.nodeSubKind === 'message' || selection.kind === 'edge') {
        const m = workspace.extended.seq.messages.find((x) => x.id === id);
        if (!m) return null;
        const patchM = (patch: Partial<typeof m>) =>
          onUpdateWorkspace((w) => ({
            ...w,
            extended: {
              ...w.extended,
              seq: {
                ...w.extended.seq,
                messages: w.extended.seq.messages.map((x) => (x.id === id ? { ...x, ...patch } : x)),
              },
            },
          }));
        return (
          <div className="space-y-3">
            <div className="font-mono text-[10px] font-bold text-indigo-300">MESSAGE SÉQUENCE</div>
            <div>
              <FieldLabel>Signature / Libellé</FieldLabel>
              <input value={m.label} onChange={(e) => patchM({ label: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
            <div>
              <FieldLabel>Type</FieldLabel>
              <select value={m.kind} onChange={(e) => patchM({ kind: e.target.value as SeqMessageKind })} className={inputCls}>
                <option value="sync">Synchrone (flèche pleine)</option>
                <option value="async">Asynchrone (flèche ouverte)</option>
                <option value="reply">Retour (pointillée)</option>
                <option value="self">Auto-appel</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <FieldLabel>De</FieldLabel>
                <select value={m.from} onChange={(e) => patchM({ from: e.target.value })} className={inputCls}>
                  {workspace.extended.seq.lifelines.map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <FieldLabel>Vers</FieldLabel>
                <select value={m.to} onChange={(e) => patchM({ to: e.target.value })} className={inputCls}>
                  {workspace.extended.seq.lifelines.map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <FieldLabel>Garde optionnelle</FieldLabel>
              <input value={m.guard ?? ''} placeholder="ex: ok == true" onChange={(e) => patchM({ guard: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
          </div>
        );
      }
      if (selection.nodeSubKind === 'fragment') {
        const f = workspace.extended.seq.fragments.find((x) => x.id === id);
        if (!f) return null;
        const patchF = (patch: Partial<typeof f>) =>
          onUpdateWorkspace((w) => ({
            ...w,
            extended: {
              ...w.extended,
              seq: {
                ...w.extended.seq,
                fragments: w.extended.seq.fragments.map((x) => (x.id === id ? { ...x, ...patch } : x)),
              },
            },
          }));
        return (
          <div className="space-y-3">
            <div className="font-mono text-[10px] font-bold text-indigo-300">FRAGMENT COMBINÉ</div>
            <div>
              <FieldLabel>Opérateur</FieldLabel>
              <select value={f.kind} onChange={(e) => patchF({ kind: e.target.value as SeqFragmentKind })} className={inputCls}>
                <option value="alt">alt</option>
                <option value="opt">opt</option>
                <option value="loop">loop</option>
                <option value="par">par</option>
              </select>
            </div>
            <div>
              <FieldLabel>Condition</FieldLabel>
              <input value={f.condition} onChange={(e) => patchF({ condition: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <FieldLabel>Début (msg #)</FieldLabel>
                <input type="number" min={0} value={f.startIdx} onChange={(e) => patchF({ startIdx: Math.max(0, Number(e.target.value)) })} className={`${inputCls} font-mono`} />
              </div>
              <div>
                <FieldLabel>Fin (msg #)</FieldLabel>
                <input type="number" min={0} value={f.endIdx} onChange={(e) => patchF({ endIdx: Math.max(0, Number(e.target.value)) })} className={`${inputCls} font-mono`} />
              </div>
            </div>
          </div>
        );
      }
      const ll = workspace.extended.seq.lifelines.find((x) => x.id === id);
      if (!ll) return null;
      const patchLl = (patch: Partial<typeof ll>) =>
        onUpdateWorkspace((w) => ({
          ...w,
          extended: {
            ...w.extended,
            seq: {
              ...w.extended.seq,
              lifelines: w.extended.seq.lifelines.map((x) => (x.id === id ? { ...x, ...patch } : x)),
            },
          },
        }));
      return (
        <div className="space-y-3">
          <div className="font-mono text-[10px] font-bold text-indigo-300">LIGNE DE VIE</div>
          <div>
            <FieldLabel>Nom (:Type)</FieldLabel>
            <input value={ll.name} onChange={(e) => patchLl({ name: e.target.value })} className={inputCls} />
          </div>
          <div>
            <FieldLabel>Stéréotype</FieldLabel>
            <input value={ll.stereotype} onChange={(e) => patchLl({ stereotype: e.target.value })} className={`${inputCls} font-mono`} />
          </div>
          <div>
            <FieldLabel>Couleur</FieldLabel>
            <ColorRow value={ll.color} onChange={(color) => patchLl({ color })} />
          </div>
        </div>
      );
    }

    /* ── UC ── */
    if (diagram === 'uc') {
      if (selection.kind === 'edge') {
        const r = workspace.extended.uc.relations.find((x) => x.id === id);
        if (!r) return null;
        return (
          <div className="space-y-3">
            <div className="font-mono text-[10px] font-bold text-rose-300">RELATION USE CASE</div>
            <div>
              <FieldLabel>Type</FieldLabel>
              <select
                value={r.kind}
                onChange={(e) =>
                  onUpdateWorkspace((w) => ({
                    ...w,
                    extended: {
                      ...w.extended,
                      uc: {
                        ...w.extended.uc,
                        relations: w.extended.uc.relations.map((x) =>
                          x.id === id ? { ...x, kind: e.target.value as UcRelationKind } : x
                        ),
                      },
                    },
                  }))
                }
                className={inputCls}
              >
                <option value="assoc">Association</option>
                <option value="include">«include»</option>
                <option value="extend">«extend»</option>
                <option value="generalize">Généralisation</option>
              </select>
            </div>
          </div>
        );
      }
      const n = workspace.extended.uc.nodes.find((x) => x.id === id);
      if (!n) return null;
      const patchN = (patch: Partial<typeof n>) =>
        onUpdateWorkspace((w) => ({
          ...w,
          extended: {
            ...w.extended,
            uc: {
              ...w.extended.uc,
              nodes: w.extended.uc.nodes.map((x) => (x.id === id ? { ...x, ...patch } : x)),
            },
          },
        }));
      return (
        <div className="space-y-3">
          <div className="font-mono text-[10px] font-bold text-rose-300">UC · {n.kind}</div>
          <div>
            <FieldLabel>Libellé</FieldLabel>
            <input value={n.label} onChange={(e) => patchN({ label: e.target.value })} className={inputCls} />
          </div>
          {n.kind === 'usecase' && (
            <>
              <div>
                <FieldLabel>Priorité</FieldLabel>
                <select value={n.priority ?? 'Haute'} onChange={(e) => patchN({ priority: e.target.value as ReqPriority })} className={inputCls}>
                  <option value="Haute">Haute</option>
                  <option value="Moyenne">Moyenne</option>
                  <option value="Basse">Basse</option>
                </select>
              </div>
              <div>
                <FieldLabel>Scénario nominal</FieldLabel>
                <textarea rows={3} value={n.nominalFlow ?? ''} onChange={(e) => patchN({ nominalFlow: e.target.value })} className={inputCls} />
              </div>
            </>
          )}
          <div>
            <FieldLabel>Couleur</FieldLabel>
            <ColorRow value={n.color} onChange={(color) => patchN({ color })} />
          </div>
        </div>
      );
    }

    /* ── ACT ── */
    if (diagram === 'act') {
      if (selection.kind === 'edge') {
        const f = workspace.extended.act.flows.find((x) => x.id === id);
        if (!f) return null;
        const patchF = (patch: Partial<typeof f>) =>
          onUpdateWorkspace((w) => ({
            ...w,
            extended: {
              ...w.extended,
              act: {
                ...w.extended.act,
                flows: w.extended.act.flows.map((x) => (x.id === id ? { ...x, ...patch } : x)),
              },
            },
          }));
        return (
          <div className="space-y-3">
            <div className="font-mono text-[10px] font-bold text-cyan-300">FLUX D’ACTIVITÉ</div>
            <div>
              <FieldLabel>Garde [condition]</FieldLabel>
              <input value={f.guard} placeholder="oui / non" onChange={(e) => patchF({ guard: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={Boolean(f.isObjectFlow)} onChange={(e) => patchF({ isObjectFlow: e.target.checked })} />
              Flux d’objet (pointillé vert)
            </label>
          </div>
        );
      }
      const n = workspace.extended.act.nodes.find((x) => x.id === id);
      if (!n) return null;
      const patchN = (patch: Partial<typeof n>) =>
        onUpdateWorkspace((w) => ({
          ...w,
          extended: {
            ...w.extended,
            act: {
              ...w.extended.act,
              nodes: w.extended.act.nodes.map((x) => (x.id === id ? { ...x, ...patch } : x)),
            },
          },
        }));
      return (
        <div className="space-y-3">
          <div className="font-mono text-[10px] font-bold text-cyan-300">ACTIVITÉ · {n.kind}</div>
          <div>
            <FieldLabel>Nom</FieldLabel>
            <input value={n.label} onChange={(e) => patchN({ label: e.target.value })} className={inputCls} />
          </div>
          {n.kind === 'action' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <FieldLabel>Couloir</FieldLabel>
                <input value={n.swimlane} onChange={(e) => patchN({ swimlane: e.target.value })} className={inputCls} />
              </div>
              <div>
                <FieldLabel>Durée</FieldLabel>
                <input value={n.durationHint ?? ''} placeholder="10 ms" onChange={(e) => patchN({ durationHint: e.target.value })} className={`${inputCls} font-mono`} />
              </div>
            </div>
          )}
          <div>
            <FieldLabel>Couleur</FieldLabel>
            <ColorRow value={n.color} onChange={(color) => patchN({ color })} />
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <aside
      data-sysml-export-ignore="true"
      className={`z-20 flex w-[320px] shrink-0 flex-col border-l transition-colors ${
        lightMode
          ? 'border-slate-200 bg-white text-slate-900'
          : 'border-white/[0.08] bg-[#060b16]/96 text-slate-100'
      }`}
    >
      {/* Header */}
      <div
        className={`flex items-center justify-between border-b px-3.5 py-2.5 ${
          lightMode ? 'border-slate-200' : 'border-white/[0.07]'
        }`}
      >
        <div className="min-w-0">
          <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#00F5D4]">
            Inspecteur de bloc / élément
          </div>
          <div className="truncate text-[10.5px] opacity-60">
            {hasSel ? `Sélection active (${meta.shortLabel})` : `Cadre ${meta.keyword} [${meta.modelElementType}]`}
          </div>
        </div>
        <div className="flex items-center gap-1">
          {hasSel && (
            <button
              type="button"
              onClick={onDeleteSelected}
              title="Supprimer l’élément sélectionné (Suppr)"
              className="rounded-md p-1 text-rose-300/80 hover:bg-rose-500/20 hover:text-rose-200 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onCollapse}
            title="Réduire l’inspecteur droit"
            className="rounded-md p-1 opacity-65 hover:bg-white/10 hover:opacity-100 cursor-pointer"
          >
            <PanelRightClose className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3.5">
        {hasSel ? (
          renderSelectedEditor()
        ) : (
          <div className="space-y-3">
            <div>
              <FieldLabel>Titre du cadre normalisé</FieldLabel>
              <input
                value={workspace.frameTitle}
                onChange={(e) =>
                  onUpdateWorkspace((w) => ({ ...w, frameTitle: e.target.value }))
                }
                placeholder="Nouveau Système"
                className={inputCls}
              />
            </div>
            <div
              className={`rounded-xl border p-2.5 font-mono text-[10px] leading-relaxed ${
                lightMode ? 'border-slate-200 bg-slate-50 text-slate-600' : 'border-white/[0.08] bg-white/[0.02] text-slate-400'
              }`}
            >
              Cliquez sur un nœud ou une flèche pour éditer ses propriétés, cardinalités, couleurs, gardes ou solides ISO 3952 liés.
            </div>
          </div>
        )}

        {/* Global Real-Time Parametric Slider Simulator (`mathjs`) */}
        <div className="border-t border-white/10 pt-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-violet-300">
              <SlidersHorizontal className="h-3 w-3" />
              Paramètres &apos;values&apos; — Temps réel
            </span>
            {Object.keys(workspace.paramOverrides).length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onUpdateWorkspace((w) => ({ ...w, paramOverrides: {} }));
                  onNotify('Surcharges paramétriques réinitialisées.');
                }}
                className="inline-flex items-center gap-0.5 font-mono text-[9px] text-slate-400 hover:text-white cursor-pointer"
              >
                <RotateCcw className="h-2.5 w-2.5" /> Reset
              </button>
            )}
          </div>

          {/* Read-only live ISO 3952 coupling chips */}
          <div className="grid grid-cols-4 gap-1 font-mono text-[9.5px] tabular-nums">
            {[
              ['N', analysis.N],
              ['L', analysis.L],
              ['m', analysis.m],
              ['h', analysis.h],
            ].map(([k, v]) => (
              <div
                key={String(k)}
                className={`rounded border px-1.5 py-1 text-center ${
                  lightMode ? 'border-slate-200 bg-slate-50' : 'border-white/[0.07] bg-black/30'
                }`}
              >
                <span className="opacity-55">{k}=</span>
                <strong className="text-[#00F5D4]">{v}</strong>
              </div>
            ))}
          </div>

          {allNumericValues.length === 0 ? (
            <div className="font-mono text-[9.5px] italic opacity-50">
              Ajoutez une valeur numérique dans un bloc BDD pour piloter le simulateur paramétrique mathjs.
            </div>
          ) : (
            <div className="space-y-2">
              {allNumericValues.slice(0, 8).map((item) => {
                const maxB = Math.max(100, Math.ceil(Math.abs(item.value) * 3));
                const minB = item.value < 0 ? Math.floor(item.value * 2) : 0;
                return (
                  <div key={`${item.blockId}-${item.idx}`} className="space-y-0.5">
                    <div className="flex items-center justify-between font-mono text-[10px] tabular-nums">
                      <span className="truncate opacity-80" title={`${item.blockName}.${item.name}`}>
                        {item.name}
                      </span>
                      <span className="font-bold text-[#00F5D4]">
                        {item.value} {item.unit}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={minB}
                      max={maxB}
                      step={maxB <= 10 ? 0.1 : maxB <= 100 ? 0.5 : 1}
                      value={item.value}
                      onChange={(e) =>
                        handleSlideBlockValue(item.blockId, item.idx, item.name, Number(e.target.value))
                      }
                      className="h-1.5 w-full accent-violet-400 cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* Live mathjs constraint verdicts */}
          {evalResults.length > 0 && (
            <div className="space-y-1 pt-1">
              <div className="font-mono text-[9px] uppercase opacity-55">
                Équations mathjs ({evalResults.length})
              </div>
              {evalResults.map((ev) => (
                <div
                  key={ev.id}
                  className={`flex items-center justify-between rounded-md border px-2 py-1 font-mono text-[9.5px] tabular-nums ${
                    ev.status === 'pass'
                      ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
                      : ev.status === 'fail'
                        ? 'border-rose-400/40 bg-rose-500/12 text-rose-200'
                        : 'border-white/10 bg-white/[0.02] text-slate-300'
                  }`}
                >
                  <span className="inline-flex items-center gap-1 truncate">
                    {ev.status === 'pass' ? (
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                    ) : ev.status === 'fail' ? (
                      <AlertTriangle className="h-3 w-3 shrink-0" />
                    ) : null}
                    <span className="truncate">{ev.outputSymbol}</span>
                  </span>
                  <span className="shrink-0 font-bold">
                    {ev.computedValue !== null ? `${ev.formattedValue} ${ev.unit}` : 'ERR'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
