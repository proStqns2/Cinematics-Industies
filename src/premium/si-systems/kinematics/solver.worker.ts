import { sampleFourBar, type FourBarGeometry } from './PlanarSolver.ts';

self.onmessage = (event: MessageEvent<{ requestId: string; geometry: FourBarGeometry; durationSec: number; angularSpeedRadSec: number; samples: number }>) => {
  const { requestId, geometry, durationSec, angularSpeedRadSec, samples } = event.data;
  try {
    const result = sampleFourBar(geometry, durationSec, angularSpeedRadSec, samples);
    self.postMessage({ requestId, ok: true, result });
  } catch (error) {
    self.postMessage({ requestId, ok: false, error: error instanceof Error ? error.message : 'Échec du solveur cinématique.' });
  }
};
