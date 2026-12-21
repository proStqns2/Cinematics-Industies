/**
 * SI-STUDIO — SESSION TERMINAL BRIDGE (PROMPT TOTAL · §3.3)
 *
 * Orchestrateur bidirectionnel et TYPÉ (Zod) entre le terminal unifié
 * (Clay / Demios / Anti-Gravity) et le modèle cinématique unique.
 *
 *  • Terminal → Schéma : `runTranscript()` parse un transcript tagué
 *    ([CLAY]/[DEMIOS]/[ANTI-GRAVITY]) et applique chaque opération validée
 *    au modèle, en journalisant chaque effet avec le tag agent.
 *  • Schéma → Terminal : `applyOp()` (appelé depuis le canvas/UI) met à jour
 *    le modèle ET journalise la commande terminale équivalente
 *    (`modelActionToCommand`), traçable côté terminal.
 *
 * Règle 1 : aucune liaison factice. Toute opération invalide produit un log
 * d'erreur explicite et ne mute pas le modèle. La mobilité délègue au solveur réel.
 *
 * Module pur (aucun React) → testable et branchable dans n'importe quel atelier.
 */
import {
  KinematicModelV1Schema,
  type KinematicModelV1,
} from '../core/mechanics/kinematicModel';
import {
  applyOpToModel,
  modelActionToCommand,
  parseTerminalTranscript,
  type TerminalAgent,
  type TerminalLog,
  type TerminalOp,
} from './terminalBridge';

export class TerminalSession {
  private model: KinematicModelV1;
  private logs: TerminalLog[] = [];

  constructor(initial: KinematicModelV1) {
    const parsed = KinematicModelV1Schema.safeParse(initial);
    if (!parsed.success) {
      throw new Error(`TerminalSession: modèle initial invalide — ${parsed.error.issues[0]?.message ?? 'schéma rejeté'}`);
    }
    this.model = parsed.data;
  }

  getModel(): KinematicModelV1 {
    return this.model;
  }

  getLogs(): TerminalLog[] {
    return [...this.logs];
  }

  /** Exécute un transcript complet (lignes taguées [CLAY]/[DEMIOS]/[ANTI-GRAVITY]). */
  runTranscript(text: string): TerminalLog[] {
    const { ops, logs } = parseTerminalTranscript(text);
    this.logs.push(...logs);
    for (const { op, agent } of ops) {
      const res = applyOpToModel(this.model, op, agent);
      this.model = res.model;
      this.logs.push(res.log);
    }
    return this.getLogs();
  }

  /** Applique une opération unique (ex. depuis le canvas) et journalise la commande équivalente (Schéma → Terminal). */
  applyOp(op: TerminalOp, agent: TerminalAgent = 'DEMIOS'): TerminalLog {
    const res = applyOpToModel(this.model, op, agent);
    this.model = res.model;
    this.logs.push(res.log);
    return res.log;
  }

  /** Renvoie la commande terminale équivalente à une action de modèle (sens Schéma → Terminal). */
  toCommand(op: TerminalOp, agent: TerminalAgent = 'DEMIOS'): string {
    return modelActionToCommand(agent, op);
  }

  /** Efface l'historique des logs (le modèle est conservé). */
  clearLogs(): void {
    this.logs = [];
  }
}
