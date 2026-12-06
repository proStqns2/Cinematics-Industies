import React, { useState } from 'react';
import { Check, Database, Plus, ShieldCheck, Zap, AlertTriangle } from 'lucide-react';
import type { SDCapMode, SDNode, SDNodeKind } from '../../types/systemDesign';

export interface DatabaseEngineSpec {
  id: string;
  name: string;
  shortName: string;
  family: 'SQL' | 'NoSQL';
  subType: string;
  accent: string;
  nodeKind: SDNodeKind;
  capMode: SDCapMode;
  port: number;
  consistency: string;
  latencyP99: string;
  throughputNote: string;
  scaling: string;
  idealFor: string;
  pitfall: string;
  defaultReplicas: number;
  defaultStorageGb: number;
  iconKey:
    | 'mysql'
    | 'postgres'
    | 'mssql'
    | 'oracle'
    | 'sqlite'
    | 'mongodb'
    | 'cassandra'
    | 'couchdb'
    | 'redis'
    | 'neo4j';
}

export const DATABASE_CATALOG_10: DatabaseEngineSpec[] = [
  // Row 1 — Relational (SQL)
  {
    id: 'mysql',
    name: 'MySQL',
    shortName: 'MySQL',
    family: 'SQL',
    subType: 'Relationnel OLTP (InnoDB)',
    accent: '#00758F',
    nodeKind: 'sql_db',
    capMode: 'CP',
    port: 3306,
    consistency: 'ACID fort (MVCC InnoDB)',
    latencyP99: '2–8 ms',
    throughputNote: '10k–40k QPS / primaire + read replicas',
    scaling: 'Réplicas lecture, Vitess / ProxySQL sharding',
    idealFor: 'E-commerce, CMS, applications web transactionnelles classiques',
    pitfall: 'Sharding horizontal natif absent sans Vitess',
    defaultReplicas: 2,
    defaultStorageGb: 500,
    iconKey: 'mysql',
  },
  {
    id: 'postgresql',
    name: 'PostgreSQL',
    shortName: 'PostgreSQL',
    family: 'SQL',
    subType: 'Objet-Relationnel ACID + JSONB + pgvector',
    accent: '#336791',
    nodeKind: 'sql_db',
    capMode: 'CP',
    port: 5432,
    consistency: 'ACID strict (SSI / MVCC)',
    latencyP99: '2–10 ms',
    throughputNote: '8k–35k QPS + index GIN/GiST/HNSW',
    scaling: 'Streaming replication, Citus, Patroni HA',
    idealFor: 'FinTech, SaaS, données relationnelles + JSONB + recherche vectorielle',
    pitfall: 'Connexions lourdes (PgBouncer requis) & bloat MVCC (autovacuum)',
    defaultReplicas: 3,
    defaultStorageGb: 1000,
    iconKey: 'postgres',
  },
  {
    id: 'mssql',
    name: 'Microsoft SQL Server',
    shortName: 'SQL Server',
    family: 'SQL',
    subType: 'Relationnel Enterprise T-SQL',
    accent: '#CC2927',
    nodeKind: 'sql_db',
    capMode: 'CP',
    port: 1433,
    consistency: 'ACID + Always On AG',
    latencyP99: '3–12 ms',
    throughputNote: 'Haute perf BI / Columnstore / In-Memory OLTP',
    scaling: 'Always On Availability Groups, partitionnement',
    idealFor: 'ERP, SI d’entreprise .NET/Azure, entrepôts hybrides HTAP',
    pitfall: 'Coût de licence par cœur élevé à grande échelle',
    defaultReplicas: 2,
    defaultStorageGb: 2000,
    iconKey: 'mssql',
  },
  {
    id: 'oracle',
    name: 'Oracle Database',
    shortName: 'Oracle DB',
    family: 'SQL',
    subType: 'Multi-modèle Enterprise PL/SQL',
    accent: '#F80000',
    nodeKind: 'sql_db',
    capMode: 'CP',
    port: 1521,
    consistency: 'ACID + Oracle RAC / Data Guard',
    latencyP99: '2–9 ms',
    throughputNote: 'Multi-nœuds actif-actif RAC haute criticité',
    scaling: 'RAC, Exadata, Oracle Sharding',
    idealFor: 'Banque, télécoms, gouvernements, systèmes critiques zéro-perte',
    pitfall: 'Complexité d’administration & licences Enterprise',
    defaultReplicas: 2,
    defaultStorageGb: 4000,
    iconKey: 'oracle',
  },
  {
    id: 'sqlite',
    name: 'SQLite',
    shortName: 'SQLite',
    family: 'SQL',
    subType: 'Embarqué Serverless (1 fichier, WAL)',
    accent: '#59A5D8',
    nodeKind: 'sql_db',
    capMode: 'CP',
    port: 0,
    consistency: 'ACID complet (mode WAL)',
    latencyP99: '< 0.5 ms',
    throughputNote: '100k+ lectures/s en local · 1 écrivain simultané',
    scaling: 'Edge / mobile / LiteFS / Turso (libSQL)',
    idealFor: 'Apps embarquées, mobile, IoT, micro-sites edge à fort ratio lecture',
    pitfall: 'Un seul writer concurrent par fichier (inadapté aux écritures distribuées massives)',
    defaultReplicas: 1,
    defaultStorageGb: 50,
    iconKey: 'sqlite',
  },
  // Row 2 — NoSQL / Wide-Column / Document / KV / Graph
  {
    id: 'mongodb',
    name: 'MongoDB',
    shortName: 'MongoDB',
    family: 'NoSQL',
    subType: 'Document Store BSON / JSON',
    accent: '#13AA52',
    nodeKind: 'nosql_db',
    capMode: 'CP',
    port: 27017,
    consistency: 'CP configurable (WriteConcern majority)',
    latencyP99: '3–12 ms',
    throughputNote: '20k–80k ops/s en replica set / sharded cluster',
    scaling: 'Auto-sharding natif par shard key',
    idealFor: 'Catalogues flexibles, profils utilisateurs, IoT, CMS rapides',
    pitfall: 'Jointures $lookup coûteuses & mauvaise shard key créant des hot shards',
    defaultReplicas: 3,
    defaultStorageGb: 1000,
    iconKey: 'mongodb',
  },
  {
    id: 'cassandra',
    name: 'Apache Cassandra',
    shortName: 'Cassandra',
    family: 'NoSQL',
    subType: 'Wide-Column Distribué (Anneau Masterless)',
    accent: '#42B6E6',
    nodeKind: 'nosql_db',
    capMode: 'AP',
    port: 9042,
    consistency: 'Cohérence ajustable (ONE / QUORUM / LOCAL_QUORUM)',
    latencyP99: '4–15 ms',
    throughputNote: '100k–1M+ écritures/s linéaire (LSM-tree)',
    scaling: 'Horizontal sans SPOF multi-datacenter',
    idealFor: 'Messagerie (Discord/WhatsApp), séries temporelles, télémétrie IoT, feeds',
    pitfall: 'Pas de jointures / requêtes ad-hoc : modélisation strictement query-driven',
    defaultReplicas: 3,
    defaultStorageGb: 5000,
    iconKey: 'cassandra',
  },
  {
    id: 'couchdb',
    name: 'CouchDB',
    shortName: 'CouchDB',
    family: 'NoSQL',
    subType: 'Document HTTP/JSON + Réplication Offline-First',
    accent: '#E42528',
    nodeKind: 'nosql_db',
    capMode: 'AP',
    port: 5984,
    consistency: 'Eventual consistency (MVCC multi-master)',
    latencyP99: '5–18 ms',
    throughputNote: 'Réplication bidirectionnelle PouchDB ↔ CouchDB',
    scaling: 'Clusters multi-master & synchronisation intermittente',
    idealFor: 'Applications offline-first, terrain/mobile, synchro edge distribuée',
    pitfall: 'Résolution manuelle des conflits de révision (_rev) à prévoir',
    defaultReplicas: 3,
    defaultStorageGb: 400,
    iconKey: 'couchdb',
  },
  {
    id: 'redis',
    name: 'Redis',
    shortName: 'Redis',
    family: 'NoSQL',
    subType: 'In-Memory Key-Value / Cache / Streams',
    accent: '#DC382D',
    nodeKind: 'cache',
    capMode: 'AP',
    port: 6379,
    consistency: 'Eventual en réplication async (AOF/RDB)',
    latencyP99: '< 1 ms',
    throughputNote: '100k–500k ops/s / nœud en RAM',
    scaling: 'Redis Cluster (16384 hash slots), Sentinel HA',
    idealFor: 'Cache chaud, sessions, rate-limiting, leaderboards, pub/sub temps réel',
    pitfall: 'Coût RAM élevé & risque de cache stampede / perte volatile sans AOF',
    defaultReplicas: 2,
    defaultStorageGb: 64,
    iconKey: 'redis',
  },
  {
    id: 'neo4j',
    name: 'Neo4j',
    shortName: 'Neo4j',
    family: 'NoSQL',
    subType: 'Base Graphe Native (Cypher)',
    accent: '#018BFF',
    nodeKind: 'nosql_db',
    capMode: 'CP',
    port: 7687,
    consistency: 'ACID (Causal Clustering Raft)',
    latencyP99: '3–14 ms',
    throughputNote: 'Traversées multi-sauts O(1) index-free adjacency',
    scaling: 'Causal cluster (read replicas) + Fabric federation',
    idealFor: 'Graphes sociaux, détection de fraude, recommandations, knowledge graphs',
    pitfall: 'Partitionnement horizontal des graphes très denses complexe',
    defaultReplicas: 3,
    defaultStorageGb: 600,
    iconKey: 'neo4j',
  },
];

const DbBrandSvg: React.FC<{ iconKey: DatabaseEngineSpec['iconKey'] }> = ({ iconKey }) => {
  switch (iconKey) {
    case 'mysql':
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none">
          <path d="M5 17c1.5-5 5-9.5 11-10.5-1.2 2-1.2 3.8 0 5.5 1 .8 2 1.1 3 1-2.2 1.2-4.2 1-5.8-.3-1.8 1-3.2 2.4-4 4.3" stroke="#00A8C6" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="13.5" cy="9.2" r="1" fill="#F29111" />
        </svg>
      );
    case 'postgres':
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none">
          <path d="M6.5 9.5C6.5 6.5 9 4.5 12 4.5s5.5 2 5.5 5c0 3.2-1.8 5.2-2.2 7.5-.2 1.2-1 2-2 2s-1.3-.9-1.3-2.5v-1.2c-3.2 0-5.5-2.3-5.5-5.8Z" stroke="#5B9BD5" strokeWidth="1.7" />
          <path d="M17.2 8.2c1.6-.4 2.6.8 2.3 2.7-.3 1.8-1.4 2.8-2.6 2.6M6.8 8.2C5.2 7.8 4.2 9 4.5 10.9c.3 1.8 1.4 2.8 2.6 2.6" stroke="#5B9BD5" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="10.4" cy="9.4" r="0.9" fill="#93C5FD" />
        </svg>
      );
    case 'mssql':
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none">
          <ellipse cx="12" cy="6" rx="6.5" ry="2.6" stroke="#EF4444" strokeWidth="1.7" />
          <path d="M5.5 6v11.5c0 1.5 2.9 2.6 6.5 2.6s6.5-1.1 6.5-2.6V6" stroke="#EF4444" strokeWidth="1.7" />
          <path d="M5.5 11.7c0 1.5 2.9 2.6 6.5 2.6s6.5-1.1 6.5-2.6" stroke="#FCA5A5" strokeWidth="1.3" />
        </svg>
      );
    case 'oracle':
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none">
          <rect x="3" y="7.5" width="18" height="9" rx="4.5" stroke="#F80000" strokeWidth="2.3" />
        </svg>
      );
    case 'sqlite':
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none">
          <rect x="4" y="4" width="16" height="16" rx="3" fill="#0F4C81" fillOpacity="0.45" stroke="#59A5D8" strokeWidth="1.5" />
          <path d="M9 17.5C10.5 12 13.5 8 17.5 6.5c-1 4-3.8 7-8.5 11Z" fill="#7DD3FC" />
        </svg>
      );
    case 'mongodb':
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none">
          <path d="M12 3.5c3.5 4 4.8 7.6 4.2 11.2-.5 2.4-2.2 4-4.2 5.1-2-1.1-3.7-2.7-4.2-5.1C7.2 11.1 8.5 7.5 12 3.5Z" fill="#13AA52" fillOpacity="0.28" stroke="#22C55E" strokeWidth="1.6" />
          <path d="M12 7v14" stroke="#86EFAC" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case 'cassandra':
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none">
          <path d="M3 12c2.8-4 5.8-5.5 9-5.5S18.2 8 21 12c-2.8 4-5.8 5.5-9 5.5S5.8 16 3 12Z" stroke="#38BDF8" strokeWidth="1.6" />
          <circle cx="12" cy="12" r="2.7" fill="#38BDF8" fillOpacity="0.4" stroke="#BAE6FD" strokeWidth="1.4" />
        </svg>
      );
    case 'couchdb':
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none">
          <rect x="4.5" y="10.5" width="15" height="6" rx="1.8" fill="#E42528" fillOpacity="0.3" stroke="#F87171" strokeWidth="1.6" />
          <path d="M6.5 10.5V8.3c0-1 .8-1.8 1.8-1.8h7.4c1 0 1.8.8 1.8 1.8v2.2M6 16.5v2M18 16.5v2" stroke="#F87171" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'redis':
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none">
          <path d="M12 4.5 20 8.5 12 12.5 4 8.5 12 4.5Z" fill="#DC382D" fillOpacity="0.45" stroke="#F87171" strokeWidth="1.4" />
          <path d="m4 12.5 8 4 8-4M4 16.2l8 4 8-4" stroke="#EF4444" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'neo4j':
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none">
          <path d="M7.5 15.5 11.5 8l5.5 5.5-9.5 2Z" stroke="#60A5FA" strokeWidth="1.4" />
          <circle cx="11.5" cy="7.5" r="2.5" fill="#018BFF" />
          <circle cx="6.8" cy="15.8" r="2.2" fill="#34D399" />
          <circle cx="17.2" cy="14" r="2.4" fill="#38BDF8" />
        </svg>
      );
  }
};

interface DatabaseCatalogBarProps {
  onInsertNode: (node: SDNode, engine: DatabaseEngineSpec) => void;
  existingNodeCount: number;
}

export function buildSdNodeFromDatabase(
  spec: DatabaseEngineSpec,
  existingNodeCount: number
): SDNode {
  const slug = `${spec.id}-${existingNodeCount + 1}`;
  return {
    id: `db-${slug}-${Date.now().toString(36).slice(-3)}`,
    kind: spec.nodeKind,
    label: spec.name,
    role: spec.subType,
    tech: `${spec.name}${spec.port ? ` :${spec.port}` : ' (embedded)'}`,
    replicas: spec.defaultReplicas,
    capMode: spec.capMode,
    x: 680 + (existingNodeCount % 3) * 190,
    y: 120 + Math.floor(existingNodeCount / 3) * 135,
    width: 175,
    height: 78,
    notes: `${spec.consistency}. p99=${spec.latencyP99}. Scaling : ${spec.scaling}.`,
  };
}

/**
 * Barre sélectrice 10 bases de données (SQL + NoSQL) inspirée de image-9.png.
 * Cliquer affiche la fiche technique d'ingénierie et permet d'injecter un vrai
 * nœud `SDNode` dans le canvas 2D & la scène 3D active.
 */
export const DatabaseCatalogBar: React.FC<DatabaseCatalogBarProps> = ({
  onInsertNode,
  existingNodeCount,
}) => {
  const [selectedId, setSelectedId] = useState<string>('postgresql');
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const sqlRow = DATABASE_CATALOG_10.slice(0, 5);
  const nosqlRow = DATABASE_CATALOG_10.slice(5, 10);
  const active =
    DATABASE_CATALOG_10.find((d) => d.id === selectedId) || DATABASE_CATALOG_10[1];

  const handleInsert = (spec: DatabaseEngineSpec) => {
    const node = buildSdNodeFromDatabase(spec, existingNodeCount);
    onInsertNode(node, spec);
    setJustAddedId(spec.id);
    window.setTimeout(() => setJustAddedId(null), 1500);
  };

  return (
    <div className="rounded-xl border border-[#2a313b] bg-[#0d1015]/95 p-3 shadow-lg">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-slate-300">
          <Database className="h-3.5 w-3.5 text-[#20B879]" />
          Catalogue Bases de Données (5 SQL · 5 NoSQL)
        </div>
        <span className="font-mono text-[9px] text-slate-500">
          Cliquer pour inspecter · Double-clic ou bouton pour injecter dans 2D/3D
        </span>
      </div>

      {/* 2-Row Dark Pill Grid matching image-9.png */}
      <div className="space-y-1.5">
        {[sqlRow, nosqlRow].map((row, rowIdx) => (
          <div
            key={rowIdx}
            className="flex flex-wrap items-center gap-1.5"
          >
            {row.map((db) => {
              const isSelected = db.id === active.id;
              return (
                <button
                  key={db.id}
                  type="button"
                  onClick={() => setSelectedId(db.id)}
                  onDoubleClick={() => handleInsert(db)}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-[11.5px] font-semibold transition cursor-pointer ${
                    isSelected
                      ? 'border-[#20B879]/85 bg-[#19222b] text-white shadow-[0_0_16px_-6px_rgba(32,184,121,0.7)]'
                      : 'border-[#2e343e] bg-[#16191f] text-slate-200 hover:border-slate-500 hover:bg-[#1e232c]'
                  }`}
                >
                  <DbBrandSvg iconKey={db.iconKey} />
                  <span>{db.name}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {/* Concise Engineering Spec Strip for Selected Database */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800/90 bg-[#080b10] px-3 py-2 text-[11px]">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-white">{active.name}</span>
            <span
              className="rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold"
              style={{
                borderColor: `${active.accent}77`,
                color: '#E6EDF3',
                backgroundColor: `${active.accent}22`,
              }}
            >
              {active.family} · {active.capMode}
            </span>
            <span className="font-mono text-[9.5px] text-slate-400">
              {active.subType}
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[9.5px] text-emerald-300">
              <Zap className="h-2.5 w-2.5" /> p99 {active.latencyP99}
            </span>
            {active.port > 0 && (
              <span className="font-mono text-[9px] text-slate-500">port {active.port}</span>
            )}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[10px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3 w-3 text-cyan-400" />
              <strong className="text-slate-300">Cohérence :</strong> {active.consistency}
            </span>
            <span>
              <strong className="text-slate-300">Idéal :</strong> {active.idealFor}
            </span>
            <span className="inline-flex items-center gap-1 text-amber-300/90">
              <AlertTriangle className="h-2.5 w-2.5" /> {active.pitfall}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => handleInsert(active)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#20B879]/80 bg-[#087A50] px-3 py-1.5 font-mono text-[10px] font-semibold text-white hover:brightness-110 cursor-pointer"
        >
          {justAddedId === active.id ? (
            <>
              <Check className="h-3.5 w-3.5" /> Ajouté au canvas
            </>
          ) : (
            <>
              <Plus className="h-3.5 w-3.5" /> Ajouter au canvas 2D/3D
            </>
          )}
        </button>
      </div>
    </div>
  );
};
