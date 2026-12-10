export type NumberRecord = Record<string, number>;

function finite(value: number, label: string): void {
  if (!Number.isFinite(value)) throw new Error(`${label} must be finite.`);
}
function positive(value: number, label: string): void {
  finite(value, label);
  if (value <= 0) throw new Error(`${label} must be greater than zero.`);
}
function nonnegative(value: number, label: string): void {
  finite(value, label);
  if (value < 0) throw new Error(`${label} must be zero or greater.`);
}

/** Adiabatic, single, lumped thermal node; excludes thermal resistance and losses. */
export function solveLumpedAdiabatic(input: { massKg: number; specificHeatJPerKgK: number; heatRateW: number; durationS: number; initialTemperatureK: number }): NumberRecord {
  positive(input.massKg, 'Mass');
  positive(input.specificHeatJPerKgK, 'Specific heat');
  nonnegative(input.durationS, 'Duration');
  positive(input.initialTemperatureK, 'Initial temperature');
  finite(input.heatRateW, 'Heat rate');
  const energyJ = input.heatRateW * input.durationS;
  const temperatureRiseK = energyJ / (input.massKg * input.specificHeatJPerKgK);
  const finalTemperatureK = input.initialTemperatureK + temperatureRiseK;
  if (![energyJ, temperatureRiseK, finalTemperatureK].every(Number.isFinite)) throw new Error('Thermal solution is outside the finite numerical range.');
  return { energyJ, temperatureRiseK, finalTemperatureK };
}

/** Steady-property, incompressible-coefficient external-flow analytic estimate (no CFD). */
export function analyzeExternalFlow(input: { densityKgM3: number; viscosityPaS: number; velocityMS: number; lengthM: number; soundSpeedMS: number; areaM2: number; liftCoefficient: number; zeroLiftDragCoefficient: number; inducedDragFactor: number }): NumberRecord {
  positive(input.densityKgM3, 'Density');
  positive(input.viscosityPaS, 'Dynamic viscosity');
  positive(input.lengthM, 'Characteristic length');
  positive(input.soundSpeedMS, 'Speed of sound');
  positive(input.areaM2, 'Reference area');
  nonnegative(input.velocityMS, 'Velocity');
  nonnegative(input.zeroLiftDragCoefficient, 'Zero-lift drag coefficient');
  nonnegative(input.inducedDragFactor, 'Induced drag factor');
  finite(input.liftCoefficient, 'Lift coefficient');
  const reynoldsNumber = input.densityKgM3 * input.velocityMS * input.lengthM / input.viscosityPaS;
  const machNumber = input.velocityMS / input.soundSpeedMS;
  const dynamicPressurePa = 0.5 * input.densityKgM3 * input.velocityMS ** 2;
  const dragCoefficient = input.zeroLiftDragCoefficient + input.inducedDragFactor * input.liftCoefficient ** 2;
  const liftN = dynamicPressurePa * input.areaM2 * input.liftCoefficient;
  const dragN = dynamicPressurePa * input.areaM2 * dragCoefficient;
  const values = [reynoldsNumber, machNumber, dynamicPressurePa, dragCoefficient, liftN, dragN];
  if (!values.every(Number.isFinite)) throw new Error('Aerodynamic estimate is outside the finite numerical range.');
  return { reynoldsNumber, machNumber, dynamicPressurePa, liftN, dragCoefficient, dragN };
}

/** Uniform axial bar estimate using N, mm² and MPa units. */
export function calculateAxialStress(input: { forceN: number; areaMm2: number; yieldStrengthMpa: number; requiredFactorOfSafety: number }): Record<string, number | string> {
  positive(input.areaMm2, 'Area');
  positive(input.yieldStrengthMpa, 'Yield strength');
  positive(input.requiredFactorOfSafety, 'Required factor of safety');
  nonnegative(input.forceN, 'Axial force magnitude');
  const axialStressMpa = input.forceN / input.areaMm2;
  if (axialStressMpa === 0) return { axialStressMpa, factorOfSafety: 'not applicable at zero stress', requiredFactorOfSafety: input.requiredFactorOfSafety, verdict: 'Inconclusive' };
  const factorOfSafety = input.yieldStrengthMpa / axialStressMpa;
  if (!Number.isFinite(factorOfSafety)) throw new Error('Factor of safety is outside the finite numerical range.');
  const passed = factorOfSafety >= input.requiredFactorOfSafety;
  return { axialStressMpa, factorOfSafety, requiredFactorOfSafety: input.requiredFactorOfSafety, verdict: passed ? 'Satisfied' : 'Not satisfied' };
}

/** Spatial Grübler–Kutzbach estimate; special geometry and redundant constraints are not resolved. */
export function estimateSpatialMobility(input: { bodiesIncludingGround: number; revoluteJoints: number; prismaticJoints: number; fixedJoints: number }): Record<string, number | string> {
  const fields = Object.entries(input);
  for (const [key, value] of fields) {
    if (!Number.isInteger(value) || !Number.isFinite(value)) throw new Error(`${key} must be a finite integer.`);
  }
  if (input.bodiesIncludingGround < 1) throw new Error('At least one body (the ground) is required.');
  if (input.revoluteJoints < 0 || input.prismaticJoints < 0 || input.fixedJoints < 0) throw new Error('Joint counts cannot be negative.');
  const jointCount = input.revoluteJoints + input.prismaticJoints + input.fixedJoints;
  const mobilityDof = 6 * (input.bodiesIncludingGround - 1 - jointCount) + input.revoluteJoints + input.prismaticJoints;
  const interpretation = mobilityDof < 0 ? 'overconstrained estimate' : mobilityDof === 0 ? 'zero mobility estimate' : 'mobility estimate';
  return { bodiesIncludingGround: input.bodiesIncludingGround, joints: jointCount, mobilityDof, interpretation };
}
