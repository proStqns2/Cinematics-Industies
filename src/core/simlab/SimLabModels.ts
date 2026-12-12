import type { SimLabModelId, SimLabParameterSpec } from './simLabSchema';

export interface SimLabModelDefinition {
  id: SimLabModelId;
  title: string;
  domain: string;
  summary: string;
  equations: string[];
  stateNames: string[];
  initialState: number[];
  derivatives: string[];
  parameters: SimLabParameterSpec[];
  sourceMatlab: string;
  sourcePython: string;
  field: boolean;
}

const p = (key: string, label: string, min: number, max: number, value: number, step: number, unit = ''): SimLabParameterSpec => ({ key, label, min, max, value, step, unit });
const makeSource = (language: 'matlab' | 'python', id: string, equations: string[], params: SimLabParameterSpec[], y0: number[], duration: number) => {
  const comment = language === 'matlab' ? '%' : '#';
  const declarations = params.map((parameter) => `${comment} @param ${parameter.key} "${parameter.label}" ${parameter.min} ${parameter.max} ${parameter.value} ${parameter.step} ${parameter.unit}`).join('\n');
  const assignments = params.map((parameter) => `${parameter.key} = ${parameter.value}`).join(language === 'matlab' ? ';\n' : '\n');
  const rhs = equations.join(language === 'matlab' ? '; ' : ', ');
  if (language === 'matlab') return `${comment} SI-SimLab · ${id}\n${declarations}\n${assignments};\n[t, y] = ode45(@(t,y) [${rhs}], [0 ${duration}], [${y0.join(' ')}]);\nplot(t, y);`;
  const pyRhs = equations.map((line) => line.replace(/\by\((\d+)\)/g, (_match, index: string) => `y[${Number(index) - 1}]`)).join(', ');
  return `${comment} SI-SimLab · ${id}\n${declarations}\n${assignments}\nresult = scipy.integrate.solve_ivp(lambda t, y: [${pyRhs}], (0, ${duration}), [${y0.join(', ')}], t_eval=np.linspace(0, ${duration}, 2001))\nt = result.t\ny = result.y\nplot(t, y)`;
};

const definitions: SimLabModelDefinition[] = [
  {
    id: 'dc-motor-pid', title: '01 · Asservissement PID moteur CC', domain: 'Électromécanique / contrôle', summary: 'Couplage électrique-induit et mécanique avec saturation de tension et intégrateur anti-windup.',
    equations: ['L·di/dt = u − R·i − Ke·ω', 'J·dω/dt = Km·i − f·ω', 'dξ/dt = ωref − ω'], stateNames: ['Courant i', 'Vitesse ω', 'Intégrale erreur ξ'], initialState: [0, 0, 0],
    derivatives: ['(clamp(Kp*(omegaRef-y2)+Ki*y3,-Vmax,Vmax)-R*y1-Ke*y2)/L', '(Km*y1-f*y2)/J', 'omegaRef-y2'],
    parameters: [p('R','Résistance R',0.2,8,2.4,0.1,'Ω'),p('L','Inductance L',0.005,0.4,0.08,0.005,'H'),p('Ke','Constante Ke',0.01,1,0.12,0.01,'V·s/rad'),p('Km','Constante Km',0.01,1,0.12,0.01,'N·m/A'),p('J','Inertie J',0.001,0.2,0.02,0.001,'kg·m²'),p('f','Frottement f',0.0001,0.1,0.004,0.0001,'N·m·s/rad'),p('Kp','Gain Kp',0,20,1.8,0.1),p('Ki','Gain Ki',0,100,12,0.5),p('Vmax','Limite tension',1,48,24,1,'V'),p('omegaRef','Consigne vitesse',10,400,120,5,'rad/s')],
    sourceMatlab: '', sourcePython: '', field: false,
  },
  {
    id: 'quarter-car', title: '02 · Suspension quart de véhicule (2 DDL)', domain: 'Vibro-acoustique / automobile', summary: 'Modèle masse-ressort-amortisseur 2 DDL avec un profil de route en échelon.',
    equations: ['ms·z̈s + cs(żs−żu)+ks(zs−zu)=0', 'mu·z̈u + cs(żu−żs)+ks(zu−zs)+kt(zu−zr)=0'], stateNames: ['Caisse zs','Vitesse caisse','Roue zu','Vitesse roue'], initialState: [0,0,0,0],
    derivatives: ['y2', '(-cs*(y2-y4)-ks*(y1-y3))/ms', 'y4', '(-cs*(y4-y2)-ks*(y3-y1)-kt*(y3-road(t)))/mu'],
    parameters: [p('ms','Masse suspendue',100,700,320,10,'kg'),p('mu','Masse non suspendue',20,120,45,2,'kg'),p('ks','Raideur suspension',8000,40000,18000,500,'N/m'),p('cs','Amortissement',300,3000,1200,50,'N·s/m'),p('kt','Raideur pneu',80000,250000,160000,5000,'N/m'),p('bump','Hauteur obstacle',0.01,0.15,0.05,0.005,'m')],
    sourceMatlab: '', sourcePython: '', field: false,
  },
  {
    id: 'inverted-pendulum', title: '03 · Pendule inversé — retour d’état', domain: 'Automatique non linéaire', summary: 'Dynamique autour de la verticale haute, action de commande bornée et retour d’état réglable.',
    equations: ['θ̇ = ω', 'θ̈ = (g/l·sin(θ) − c·ω + u/(m·l²))', 'u = sat(−Kθ·θ − Kω·ω)'], stateNames: ['Angle θ','Vitesse angulaire ω'], initialState: [0.16, 0],
    derivatives: ['y2', 'g/length*sin(y1)-damping*y2+clamp(-Ktheta*y1-Komega*y2,-Umax,Umax)/(mass*length^2)'],
    parameters: [p('mass','Masse',0.1,5,0.8,0.05,'kg'),p('length','Longueur',0.1,2,0.55,0.02,'m'),p('damping','Frottement',0.001,0.5,0.025,0.005),p('g','Gravité',1,15,9.81,0.01,'m/s²'),p('Ktheta','Gain angle',1,100,32,1),p('Komega','Gain vitesse',1,30,8,0.5),p('Umax','Couple max',1,30,15,0.5,'N·m')],
    sourceMatlab: '', sourcePython: '', field: false,
  },
  {
    id: 'mars-edl', title: '04 · Descente martienne (EDL)', domain: 'Mécanique du vol', summary: 'Chute verticale avec atmosphère exponentielle, traînée quadratique, parachute et rétrofusées.',
    equations: ['ż = v', 'v̇ = −gMars − ρ(z)·Cd·A·v·|v|/(2m) + aRetro(t,z)'], stateNames: ['Altitude z','Vitesse verticale v'], initialState: [12000,-600],
    derivatives: ['y2', '-3.71-0.5*0.020*Cd*area*y2*abs(y2)*exp(-max(y1,0)/11100)/mass+(y1<1500 ? 18 : 0)'],
    parameters: [p('mass','Masse véhicule',500,1500,900,25,'kg'),p('Cd','Coefficient traînée',0.8,2.2,1.45,0.05),p('area','Surface de référence',8,25,15,0.5,'m²')],
    sourceMatlab: '', sourcePython: '', field: false,
  },
  {
    id: 'rlc-circuit', title: '05 · Circuit RLC série — résonance & FFT', domain: 'Électrocinétique / signal', summary: 'Réponse transitoire du circuit RLC série à un échelon; le Worker calcule aussi la réponse fréquentielle.',
    equations: ['L·di/dt = u − R·i − vc', 'C·dvc/dt = i'], stateNames: ['Courant i','Tension condensateur vc'], initialState: [0,0],
    derivatives: ['(step(t)-R*y1-y2)/L','y1/C'],
    parameters: [p('R','Résistance R',1,100,18,1,'Ω'),p('L','Inductance L',0.005,0.5,0.12,0.005,'H'),p('C','Capacité C',0.00005,0.005,0.0008,0.00005,'F')],
    sourceMatlab: '', sourcePython: '', field: false,
  },
  {
    id: 'heat-plate-2d', title: '06 · Diffusion thermique 2D — plaque', domain: 'Thermique / EDP', summary: 'Équation de la chaleur 2D résolue sur grille par ADI Crank–Nicolson, bord gauche à température chaude imposée et trois autres bords maintenus à l’ambiante.',
    equations: ['∂T/∂t = α(∂²T/∂x² + ∂²T/∂y²) + S(x,y)', 'ADI : (I−rₓDₓ/2)T*=(I+rᵧDᵧ/2)Tⁿ, puis permutation x/y'], stateNames: ['Température centre T(0.5,0.5)'], initialState: [293.15],
    derivatives: ['0'], parameters: [p('alpha','Diffusivité α',0.000001,0.0002,0.000045,0.000001,'m²/s'),p('hotTemp','Température bord chaud',320,500,420,5,'K'),p('ambient','Température initiale',273,310,293.15,0.5,'K'),p('source','Source volumique',0,200,30,2,'K/s')],
    sourceMatlab: '', sourcePython: '', field: true,
  },
  {
    id: 'robot-arm-2dof', title: '07 · Bras robotique plan — 2 DDL', domain: 'Robotique / dynamique de Lagrange', summary: 'Équations couplées à deux articulations, matrice d’inertie et couples moteurs proportionnels.',
    equations: ['M(q)q̈ + C(q,q̇)q̇ + G(q) = τ', 'q̈ = M(q)⁻¹(τ − C(q,q̇)q̇ − G(q))'], stateNames: ['q₁','ω₁','q₂','ω₂'], initialState: [0.45,0,0.3,0],
    derivatives: ['y2','(tau1-0.45*cos(y3)*y4*y4-8*sin(y1)-1.2*y2)/(2.2+0.7*cos(y3))','y4','(tau2+0.45*sin(y3)*y2*y2-3*sin(y1+y3)-0.35*y4)/(0.8+0.35*cos(y3))'],
    parameters: [p('tau1','Couple axe 1',-20,20,5,0.5,'N·m'),p('tau2','Couple axe 2',-10,10,2,0.25,'N·m')],
    sourceMatlab: '', sourcePython: '', field: false,
  },
  {
    id: 'counterflow-exchanger', title: '08 · Échangeur thermique contre-courant', domain: 'Thermique / procédés', summary: 'Modèle transitoire à capacités concentrées couplées par UA; conserve le bilan énergétique des deux fluides.',
    equations: ['Ch·dTh/dt = ṁh·cp·(Th,in−Th) − UA(Th−Tc)', 'Cc·dTc/dt = ṁc·cp·(Tc,in−Tc) + UA(Th−Tc)'], stateNames: ['Température chaude Th','Température froide Tc'], initialState: [360,285],
    derivatives: ['(mh*cp*(ThIn-y1)-UA*(y1-y2))/Ch','(mc*cp*(TcIn-y2)+UA*(y1-y2))/Cc'],
    parameters: [p('mh','Débit chaud',0.05,1,0.25,0.01,'kg/s'),p('mc','Débit froid',0.05,1,0.3,0.01,'kg/s'),p('cp','Capacité thermique',800,5000,4180,50,'J/kg·K'),p('UA','UA échangeur',50,2000,450,25,'W/K'),p('ThIn','Entrée chaude',330,450,390,2,'K'),p('TcIn','Entrée froide',275,320,288,1,'K'),p('Ch','Capacité chaude',1000,50000,15000,500,'J/K'),p('Cc','Capacité froide',1000,50000,18000,500,'J/K')],
    sourceMatlab: '', sourcePython: '', field: false,
  },
  {
    id: 'van-der-pol', title: '09 · Oscillateur de Van der Pol', domain: 'Systèmes dynamiques non linéaires', summary: 'Cycle limite non linéaire et portrait de phase calculés sur l’EDO de Van der Pol.',
    equations: ['ẋ = v', 'v̇ = μ(1−x²)v − x'], stateNames: ['Position x','Vitesse v'], initialState: [2,0],
    derivatives: ['y2','mu*(1-y1^2)*y2-y1'], parameters: [p('mu','Paramètre μ',0.05,8,1.5,0.05)], sourceMatlab: '', sourcePython: '', field: false,
  },
  {
    id: 'blank-script', title: '10 · Script vierge (ODE safe subset)', domain: 'MATLAB / Python scientifique', summary: 'Éditeur de scripts borné : affectations numériques, fonctions mathématiques autorisées et ode45 / solve_ivp lambda.',
    equations: ['dy/dt = f(t,y,p) — expressions interprétées par AST mathjs', 'Pas de eval, Function(), import dynamique ni exécution de code hôte'], stateNames: ['État y₁','État y₂'], initialState: [1,0],
    derivatives: ['y2','-0.2*y2-4*y1'], parameters: [p('damping','Amortissement',0,2,0.2,0.02),p('stiffness','Raideur',0.1,20,4,0.1)], sourceMatlab: '', sourcePython: '', field: false,
  },
];

for (const model of definitions) {
  model.sourceMatlab = makeSource('matlab', model.id, model.derivatives, model.parameters, model.initialState, model.id === 'mars-edl' ? 30 : model.id === 'heat-plate-2d' ? 20 : 10);
  model.sourcePython = makeSource('python', model.id, model.derivatives, model.parameters, model.initialState, model.id === 'mars-edl' ? 30 : model.id === 'heat-plate-2d' ? 20 : 10);
}

export const SIMLAB_MODELS = definitions;
export const getSimLabModel = (id: SimLabModelId) => definitions.find((model) => model.id === id)!;
