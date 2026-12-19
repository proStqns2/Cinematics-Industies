import React from 'react';
import { isFeatureEnabled, type FeatureFlagName } from '../lib/featureFlags';

interface FeatureFlagProps {
  name: FeatureFlagName;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

// Rend `children` uniquement si le flag est activé (VITE_FEATURE_<NAME>='true'),
// sinon `fallback` (null par défaut). Sert au déploiement étrangleur (R2).
export const FeatureFlag: React.FC<FeatureFlagProps> = ({ name, children, fallback = null }) => {
  return <>{isFeatureEnabled(name) ? children : fallback}</>;
};

export default FeatureFlag;
