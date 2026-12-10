import { createContext, useContext } from 'react';
import type { BackendHealthSnapshot } from '../../components/TopNavHeader';
import type { LiveAndWorkersController } from '../../hooks/useLiveAndWorkers';
import type { MechanicalAnalysis, MechaProject } from '../../types/mecha';

export interface HomeRuntimeSnapshot {
  project: MechaProject;
  analysis: MechanicalAnalysis;
  backendHealth: BackendHealthSnapshot;
  openTabsCount: number;
  hasGeminiKey: boolean;
  workerStates: LiveAndWorkersController['workerStates'];
  liveEnabled: boolean;
}

export const HomeRuntimeContext = createContext<HomeRuntimeSnapshot | null>(null);

export function useHomeRuntime(): HomeRuntimeSnapshot {
  const value = useContext(HomeRuntimeContext);
  if (!value) throw new Error('HomeRuntimeContext is required by the home telemetry dock.');
  return value;
}
