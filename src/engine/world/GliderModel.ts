import * as THREE from 'three';
import {
  buildRibbonBatchIndices,
  createVerletRibbon,
  stepVerletRibbon,
  writeRibbonStrip,
} from '../../game/verletRibbon';
import { ProceduralMaterialSet } from './materials';

const horusTrailColor = new THREE.Color(0xfff2c2);

export interface SaqqaraGliderRig {
  root: THREE.Group;
  wingGroup: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  rudderGroup: THREE.Group;
  ballastRing: THREE.Mesh;
  waxCollar: THREE.Mesh;
  /** Runs subtle idle breathing + custom click animation in Menu or active flight deflection */
  updateVisuals: (
    time: number,
    dt: number,
    rudderAngle: number,
    wingAngle: number,
    surgeTimer: number,
    speed?: number,
    horusTrailIntensity?: number
  ) => void;
  triggerInspectPulse: () => void;
  highlightNode: (node: 'wing' | 'weight' | 'fin' | null) => void;
  dispose: () => void;
}

/**
 * High-detail carved sycamore fuselage:
 * tapered avian breast, flattened dorsal saddle for wing mounting, crisp ventral keel,
 * and chisel-fluted tail cone (canonically NO feet).
 */
function createSculptedFuselageGeometry(): THREE.BufferGeometry {
  const segsRadial = 28;
  const segsLength = 28;
  const geo = new THREE.CylinderGeometry(1, 1, 3.65, segsRadial, segsLength, false);
  geo.rotateX(Math.PI / 2); // length spans Z = [-1.825 .. +1.825], nose at -Z

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);

    // t = 0 (nose -1.825) .. 1 (tail +1.825)
    const t = THREE.MathUtils.clamp((z + 1.825) / 3.65, 0, 1);

    // Teardrop avian profile: muscular chest around t=0.28, slender tapered tail stem at t=0.92
    let rProfile: number;
    if (t < 0.08) {
      rProfile = Math.sin((t / 0.08) * (Math.PI / 2)) * 0.23;
    } else if (t < 0.34) {
      const u = (t - 0.08) / 0.26;
      rProfile = 0.23 + Math.sin(u * (Math.PI / 2)) * 0.19;
    } else {
      const u = (t - 0.34) / 0.66;
      rProfile = 0.42 * (1 - Math.pow(u, 1.32) * 0.72);
    }

    const angle = Math.atan2(y, x);
    // Flatten top saddle slightly where wings seat, sharpen ventral keel slightly
    const dorsalFlatten = y > 0 && t > 0.24 && t < 0.56 ? 0.82 : 1.0;
    const keelPull = y < 0 ? 1.08 + Math.exp(-Math.abs(x) * 3.2) * 0.14 : 0.9;
    // Archaeological chisel flutes along flanks & tail stem
    const chiselFlutes =
      t > 0.32 ? Math.sin(angle * 8.0) * 0.012 * Math.sin(t * Math.PI) : 0;
    // Subtle carved collar band ridge behind neck (t ~ 0.16)
    const collarRidge = Math.exp(-Math.pow((t - 0.16) / 0.03, 2)) * 0.018;

    const scaleR = Math.max(0.008, rProfile + chiselFlutes + collarRidge);
    x = Math.cos(angle) * scaleR * 0.92;
    y = Math.sin(angle) * scaleR * dorsalFlatten * keelPull;

    // Slight aerodynamic downward tail droop toward stern
    const spineY = t < 0.16 ? 0.04 * (1 - t / 0.16) : -Math.pow(Math.max(0, t - 0.55), 1.6) * 0.08;
    pos.setXYZ(i, x, y + spineY, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Museum-grade sculpted falcon skull with supraorbital brow ridges, cheekbone facets,
 * and crown crest.
 */
function createSculptedFalconHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.26, 22, 18);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / 0.26;
    const ny = y / 0.26;
    const nz = z / 0.26; // -Z is forward beak side

    // Narrow temple at front, wider cranial dome at back
    const frontTaper = nz < 0 ? 1.0 - Math.abs(nz) * 0.28 : 1.05;
    // Sharp overhanging raptor brow ridge above eyes
    const brow =
      Math.exp(-Math.pow((ny - 0.32) * 4.5, 2)) *
      THREE.MathUtils.smoothstep(-nz, 0.05, 0.75) *
      0.045;
    // Slight recessed eye orbital sockets under the brow
    const eyeSocket =
      (Math.exp(-((nx + 0.65) ** 2 * 10 + (ny - 0.05) ** 2 * 14)) +
        Math.exp(-((nx - 0.65) ** 2 * 10 + (ny - 0.05) ** 2 * 14))) *
      THREE.MathUtils.smoothstep(-nz, -0.1, 0.6) *
      0.038;
    // Subtle carved dorsal crest line on top of skull
    const crownCrest = Math.exp(-Math.pow(nx * 5.0, 2)) * Math.max(0, ny) * 0.028;

    x = x * frontTaper * (1.0 - eyeSocket * 1.4);
    y = y * 0.86 + brow + crownCrest;
    z = z * 1.18;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a single wing airfoil blade + 5 stepped pinion feather tips as an extruded profile
 * with beveled edges and subtle cambered dihedral arch.
 */
function createCarvedWingGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Root leading edge -> cambered outer leading edge -> stepped primary pinions -> trailing edge back to root
  shape.moveTo(0.0, -0.52);
  shape.bezierCurveTo(1.15, -0.62, 2.25, -0.44, 3.08, -0.14);
  // Stepped carved wooden primary feather tips
  shape.lineTo(3.26, -0.02);
  shape.lineTo(2.98, 0.05);
  shape.lineTo(3.18, 0.14);
  shape.lineTo(2.88, 0.20);
  shape.lineTo(3.02, 0.29);
  shape.lineTo(2.68, 0.34);
  // Swept trailing edge curve
  shape.bezierCurveTo(1.95, 0.46, 0.92, 0.56, 0.0, 0.46);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.056,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.024,
    bevelSegments: 3,
    curveSegments: 16,
  });
  geo.rotateX(Math.PI / 2);

  // Add realistic aerodynamic airfoil camber (upper surface convex, subtle tip twist washout)
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    const spanT = THREE.MathUtils.clamp(x / 3.25, 0, 1);
    const chordT = THREE.MathUtils.clamp((z + 0.58) / 1.12, 0, 1);
    const camberLift = Math.sin(chordT * Math.PI) * 0.042 * (1 - spanT * 0.45);
    const tipSweepUp = Math.pow(spanT, 2.1) * 0.075;
    // Slight chisel groove spacing along chord for carved wooden feather relief
    const featherGroove = spanT > 0.2 ? Math.sin(spanT * 38.0) * 0.004 * chordT : 0;
    y += camberLift + tipSweepUp - featherGroove;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildSaqqaraGlider(mats: ProceduralMaterialSet): SaqqaraGliderRig {
  const root = new THREE.Group();
  root.name = 'SaqqaraBirdGlider';

  const geometries: THREE.BufferGeometry[] = [];
  const localMaterials: THREE.Material[] = [];

  // Shared archaeological painted pigment materials (matte museum patina >= 0.72 roughness)
  const ochreTrimMat = new THREE.MeshStandardMaterial({
    color: 0xa45f2c,
    roughness: 0.84,
    metalness: 0.02,
  });
  const lapisTrimMat = new THREE.MeshStandardMaterial({
    color: 0x26415c,
    roughness: 0.82,
    metalness: 0.04,
  });
  const linenWrapMat = new THREE.MeshStandardMaterial({
    color: 0xc2b08d,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  localMaterials.push(ochreTrimMat, lapisTrimMat, linenWrapMat);

  // 1. Primary Silhouette: Sculpted Sycamore Fuselage & Dorsal Spine Crest
  const bodyGeo = createSculptedFuselageGeometry();
  geometries.push(bodyGeo);
  const bodyMesh = new THREE.Mesh(bodyGeo, mats.sycamore);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  root.add(bodyMesh);

  // Carved Dorsal Ridge Spine along centerline
  const dorsalGeo = new THREE.BoxGeometry(0.11, 0.09, 2.15);
  geometries.push(dorsalGeo);
  const dorsalSpine = new THREE.Mesh(dorsalGeo, mats.sycamoreDark);
  dorsalSpine.position.set(0, 0.27, 0.12);
  dorsalSpine.castShadow = true;
  root.add(dorsalSpine);

  // Ventral Stabilizer Keel Blade (replaces legs — true archaeological Saqqara silhouette)
  const keelShape = new THREE.Shape();
  keelShape.moveTo(-0.95, 0.05);
  keelShape.lineTo(0.85, 0.05);
  keelShape.quadraticCurveTo(0.95, -0.14, 0.45, -0.17);
  keelShape.lineTo(-0.55, -0.13);
  keelShape.closePath();
  const keelGeo = new THREE.ExtrudeGeometry(keelShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  keelGeo.center();
  keelGeo.rotateY(Math.PI / 2);
  geometries.push(keelGeo);
  const ventralKeel = new THREE.Mesh(keelGeo, mats.sycamoreDark);
  ventralKeel.position.set(0, -0.27, -0.05);
  ventralKeel.castShadow = true;
  root.add(ventralKeel);

  // Carved Archaeological Lapis & Ochre Shoulder Collars around neck & tail stem
  const neckBandGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.14, 20, 1, true);
  neckBandGeo.rotateX(Math.PI / 2);
  const tailBandGeo = new THREE.CylinderGeometry(0.14, 0.17, 0.16, 16, 1, true);
  tailBandGeo.rotateX(Math.PI / 2);
  geometries.push(neckBandGeo, tailBandGeo);
  const neckBand = new THREE.Mesh(neckBandGeo, lapisTrimMat);
  neckBand.position.set(0, 0.02, -1.24);
  const neckOchreBand = new THREE.Mesh(neckBandGeo, ochreTrimMat);
  neckOchreBand.scale.setScalar(1.04);
  neckOchreBand.position.set(0, 0.01, -1.09);
  const tailBand = new THREE.Mesh(tailBandGeo, lapisTrimMat);
  tailBand.position.set(0, -0.02, 1.05);
  root.add(neckBand, neckOchreBand, tailBand);

  // Usekh Pectoral Breast Collar Inlay (bronze outer crescent + lapis inner crescent under throat)
  const usekhOuterGeo = new THREE.TorusGeometry(0.32, 0.028, 8, 18, Math.PI * 0.92);
  const usekhInnerGeo = new THREE.TorusGeometry(0.27, 0.022, 8, 16, Math.PI * 0.85);
  geometries.push(usekhOuterGeo, usekhInnerGeo);
  const usekhOuter = new THREE.Mesh(usekhOuterGeo, mats.bronze);
  usekhOuter.position.set(0, -0.04, -1.04);
  usekhOuter.rotation.set(Math.PI * 0.62, 0, Math.PI * 0.96);
  const usekhInner = new THREE.Mesh(usekhInnerGeo, lapisTrimMat);
  usekhInner.position.set(0, -0.06, -1.11);
  usekhInner.rotation.set(Math.PI * 0.62, 0, Math.PI * 0.92);
  root.add(usekhOuter, usekhInner);

  // 2. Sculpted Falcon Head, Cere, Nostril Slits & Two-Part Hooked Raptor Beak
  const headGeo = createSculptedFalconHeadGeometry();
  geometries.push(headGeo);
  const headMesh = new THREE.Mesh(headGeo, mats.sycamore);
  headMesh.position.set(0, 0.09, -1.62);
  headMesh.castShadow = true;
  root.add(headMesh);

  // Wax/horn cere saddle above beak base
  const cereGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.12, 12);
  cereGeo.rotateX(Math.PI / 2);
  geometries.push(cereGeo);
  const cereMesh = new THREE.Mesh(cereGeo, ochreTrimMat);
  cereMesh.position.set(0, 0.08, -1.84);
  root.add(cereMesh);

  // Hooked upper mandible
  const beakShape = new THREE.Shape();
  beakShape.moveTo(0, 0.09);
  beakShape.lineTo(0.38, 0.03);
  beakShape.quadraticCurveTo(0.49, -0.06, 0.34, -0.22);
  beakShape.quadraticCurveTo(0.28, -0.11, 0.15, -0.05);
  beakShape.lineTo(0, -0.06);
  beakShape.closePath();
  const beakGeo = new THREE.ExtrudeGeometry(beakShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  beakGeo.center();
  beakGeo.rotateY(Math.PI / 2);
  geometries.push(beakGeo);

  const beakMesh = new THREE.Mesh(beakGeo, mats.sycamoreDark);
  beakMesh.position.set(0, 0.01, -1.98);
  beakMesh.castShadow = true;
  root.add(beakMesh);

  // Lower mandible tuck
  const lowerBeakGeo = new THREE.BoxGeometry(0.08, 0.045, 0.22);
  geometries.push(lowerBeakGeo);
  const lowerBeak = new THREE.Mesh(lowerBeakGeo, mats.sycamoreDark);
  lowerBeak.position.set(0, -0.05, -1.91);
  lowerBeak.rotation.x = 0.08;
  root.add(lowerBeak);

  // Carved nostril grooves on cere
  const nostrilSlitGeo = new THREE.BoxGeometry(0.024, 0.022, 0.075);
  geometries.push(nostrilSlitGeo);
  const nosL = new THREE.Mesh(nostrilSlitGeo, mats.obsidian);
  nosL.position.set(-0.075, 0.11, -1.87);
  nosL.rotation.y = 0.25;
  const nosR = new THREE.Mesh(nostrilSlitGeo, mats.obsidian);
  nosR.position.set(0.075, 0.11, -1.87);
  nosR.rotation.y = -0.25;
  root.add(nosL, nosR);

  // 3. Inlaid Obsidian Eyes inside Cast Bronze Eye Bezels + Painted Eye-Stripe Markings
  const eyeGeo = new THREE.SphereGeometry(0.052, 12, 10);
  const eyeBezelGeo = new THREE.TorusGeometry(0.058, 0.014, 8, 16);
  const eyeStripeGeo = new THREE.BoxGeometry(0.025, 0.032, 0.19);
  geometries.push(eyeGeo, eyeBezelGeo, eyeStripeGeo);

  const leftEye = new THREE.Mesh(eyeGeo, mats.obsidian);
  leftEye.position.set(-0.185, 0.135, -1.69);
  const rightEye = new THREE.Mesh(eyeGeo, mats.obsidian);
  rightEye.position.set(0.185, 0.135, -1.69);

  const bezelL = new THREE.Mesh(eyeBezelGeo, mats.bronze);
  bezelL.position.set(-0.185, 0.135, -1.69);
  bezelL.rotation.y = Math.PI / 2 - 0.22;
  const bezelR = new THREE.Mesh(eyeBezelGeo, mats.bronze);
  bezelR.position.set(0.185, 0.135, -1.69);
  bezelR.rotation.y = -Math.PI / 2 + 0.22;

  const malarL = new THREE.Mesh(eyeStripeGeo, lapisTrimMat);
  malarL.position.set(-0.195, 0.075, -1.62);
  malarL.rotation.set(0.35, -0.18, 0);
  const malarR = new THREE.Mesh(eyeStripeGeo, lapisTrimMat);
  malarR.position.set(0.195, 0.075, -1.62);
  malarR.rotation.set(0.35, 0.18, 0);

  root.add(leftEye, rightEye, bezelL, bezelR, malarL, malarR);

  // 4. Forward Cast-Bronze Ballast Ring Collar + Rivet Studs + Balance Plumb Lug
  const ballastGeo = new THREE.TorusGeometry(0.355, 0.046, 12, 28);
  const rivetGeo = new THREE.SphereGeometry(0.024, 6, 6);
  const plumbLugGeo = new THREE.CylinderGeometry(0.032, 0.045, 0.09, 8);
  geometries.push(ballastGeo, rivetGeo, plumbLugGeo);

  const ballastMat = mats.bronze.clone();
  localMaterials.push(ballastMat);
  const ballastRing = new THREE.Mesh(ballastGeo, ballastMat);
  ballastRing.position.set(0, 0.0, -0.78);
  ballastRing.castShadow = true;
  root.add(ballastRing);

  for (let r = 0; r < 8; r++) {
    const a = (r / 8) * Math.PI * 2;
    const rivet = new THREE.Mesh(rivetGeo, ballastMat);
    rivet.position.set(Math.cos(a) * 0.39, Math.sin(a) * 0.32, -0.78);
    root.add(rivet);
  }
  const plumbLug = new THREE.Mesh(plumbLugGeo, ballastMat);
  plumbLug.position.set(0, -0.36, -0.78);
  root.add(plumbLug);

  // 5. Composite Cambered Sycamore Wings (Left & Right) + Spars + Ribs + Linen Bindings
  const wingGroup = new THREE.Group();
  wingGroup.position.set(0, 0.11, -0.18);
  root.add(wingGroup);

  const rightWingGeo = createCarvedWingGeometry();
  const sparGeo = new THREE.CylinderGeometry(0.036, 0.022, 3.05, 8);
  sparGeo.rotateZ(-Math.PI / 2);
  const ribGeo = new THREE.BoxGeometry(0.035, 0.068, 0.78);
  const wingTrimGeo = new THREE.BoxGeometry(0.45, 0.088, 0.82);
  const lashingGeo = new THREE.TorusGeometry(0.11, 0.022, 6, 14);
  geometries.push(rightWingGeo, sparGeo, ribGeo, wingTrimGeo, lashingGeo);

  const leftWingMat = mats.sycamore.clone();
  const rightWingMat = mats.sycamore.clone();
  localMaterials.push(leftWingMat, rightWingMat);

  const buildWingAssembly = (side: -1 | 1, wingMat: THREE.Material) => {
    const mesh = new THREE.Mesh(rightWingGeo, wingMat);
    mesh.scale.x = side;
    mesh.position.set(side * 0.16, 0, 0);
    mesh.rotation.z = side * -0.045; // clean subtle dihedral
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    // Leading-edge dark hardwood spar
    const spar = new THREE.Mesh(sparGeo, mats.sycamoreDark);
    spar.position.set(1.52, 0.03, -0.44);
    spar.rotation.y = -0.11;
    mesh.add(spar);

    // 5 Chordwise structural ribs
    for (let k = 0; k < 5; k++) {
      const spanX = 0.45 + k * 0.54;
      const rib = new THREE.Mesh(ribGeo, mats.sycamoreDark);
      rib.position.set(spanX, 0.035, 0.02 - k * 0.02);
      rib.scale.z = 1.0 - k * 0.12;
      mesh.add(rib);
    }

    // Painted ceremonial ochre wing-root shoulder marking
    const shoulderTrim = new THREE.Mesh(wingTrimGeo, ochreTrimMat);
    shoulderTrim.position.set(0.32, 0.025, 0.0);
    mesh.add(shoulderTrim);

    // Linen binding straps wrapping wing saddle joint + cast-bronze root ferrules
    for (let b = 0; b < 2; b++) {
      const strap = new THREE.Mesh(lashingGeo, linenWrapMat);
      strap.position.set(0.12 + b * 0.14, 0.02, -0.18 + b * 0.34);
      strap.rotation.y = Math.PI / 2;
      strap.scale.set(1.3, 0.65, 1);
      mesh.add(strap);
    }
    const rootFerrule = new THREE.Mesh(ribGeo, mats.bronze);
    rootFerrule.position.set(0.08, 0.032, 0.0);
    rootFerrule.scale.set(1.15, 0.9, 1.05);
    mesh.add(rootFerrule);

    return mesh;
  };

  const rightWing = buildWingAssembly(1, rightWingMat);
  const leftWing = buildWingAssembly(-1, leftWingMat);
  wingGroup.add(leftWing, rightWing);

  // Subtle dusty-ochre aerodynamic wingtip dust wisps (batched 2 ribbons in 1 draw call, matte NormalBlending)
  const trailSegs = 12;
  const TRAIL_VERTS_PER_SIDE = (trailSegs + 1) * 2;
  const trailPositions = new Float32Array(TRAIL_VERTS_PER_SIDE * 2 * 3);
  const trailIndices: number[] = [];
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const xCenter = sideIdx === 0 ? -3.2 : 3.2;
    const baseVertex = sideIdx * TRAIL_VERTS_PER_SIDE;
    for (let s = 0; s <= trailSegs; s++) {
      const z = 0.16 + (s / trailSegs) * 3.8;
      const v0 = baseVertex + s * 2;
      trailPositions[v0 * 3 + 0] = xCenter - 0.07;
      trailPositions[v0 * 3 + 1] = 0.18;
      trailPositions[v0 * 3 + 2] = z;
      trailPositions[(v0 + 1) * 3 + 0] = xCenter + 0.07;
      trailPositions[(v0 + 1) * 3 + 1] = 0.18;
      trailPositions[(v0 + 1) * 3 + 2] = z;
      if (s < trailSegs) {
        const a = v0;
        const b = v0 + 1;
        const c = v0 + 2;
        const d = v0 + 3;
        trailIndices.push(a, c, b, b, c, d);
      }
    }
  }
  const trailGeo = new THREE.BufferGeometry();
  const trailPosAttr = new THREE.BufferAttribute(trailPositions, 3);
  trailGeo.setAttribute('position', trailPosAttr);
  trailGeo.setIndex(trailIndices);
  trailGeo.computeVertexNormals();
  geometries.push(trailGeo);

  const trailMat = new THREE.MeshBasicMaterial({
    color: 0xdcc5a1,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  localMaterials.push(trailMat);

  const trailMesh = new THREE.Mesh(trailGeo, trailMat);
  trailMesh.frustumCulled = false;
  wingGroup.add(trailMesh);

  // 5b. Verlet-Simulated Ceremonial Linen Saddle Streamers + Wingtip Telltales (1 draw call, zero GC)
  const VERLET_NODES = 8;
  const RIBBON_COUNT = 4;
  const RIBBON_STRIDE = VERLET_NODES * 2 * 3;
  const ribbonL = createVerletRibbon(VERLET_NODES, 0.16, -0.34, 0.14, 0.12);
  const ribbonR = createVerletRibbon(VERLET_NODES, 0.16, 0.34, 0.14, 0.12);
  const tipRibbonL = createVerletRibbon(VERLET_NODES, 0.125, -3.14, 0.24, -0.02);
  const tipRibbonR = createVerletRibbon(VERLET_NODES, 0.125, 3.14, 0.24, -0.02);
  const ribbonPositions = new Float32Array(RIBBON_COUNT * RIBBON_STRIDE);
  const ribbonIndices = buildRibbonBatchIndices(RIBBON_COUNT, VERLET_NODES);
  const linenStreamersGeo = new THREE.BufferGeometry();
  const ribbonPosAttr = new THREE.BufferAttribute(ribbonPositions, 3);
  linenStreamersGeo.setAttribute('position', ribbonPosAttr);
  linenStreamersGeo.setIndex(ribbonIndices);
  writeRibbonStrip(ribbonL, ribbonPositions, 0.03, 0);
  writeRibbonStrip(ribbonR, ribbonPositions, 0.03, RIBBON_STRIDE);
  writeRibbonStrip(tipRibbonL, ribbonPositions, 0.022, RIBBON_STRIDE * 2, 0.82);
  writeRibbonStrip(tipRibbonR, ribbonPositions, 0.022, RIBBON_STRIDE * 3, 0.82);
  linenStreamersGeo.computeVertexNormals();
  geometries.push(linenStreamersGeo);
  const linenStreamersMesh = new THREE.Mesh(linenStreamersGeo, linenWrapMat);
  linenStreamersMesh.frustumCulled = false;
  root.add(linenStreamersMesh);

  // 6. Carved Trapezoidal Tail Shelf (spread avian tail fan base)
  const tailFanShape = new THREE.Shape();
  tailFanShape.moveTo(-0.18, -0.35);
  tailFanShape.lineTo(0.18, -0.35);
  tailFanShape.lineTo(0.46, 0.42);
  tailFanShape.lineTo(-0.46, 0.42);
  tailFanShape.closePath();
  const tailShelfGeo = new THREE.ExtrudeGeometry(tailFanShape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  tailShelfGeo.rotateX(Math.PI / 2);
  geometries.push(tailShelfGeo);
  const tailShelf = new THREE.Mesh(tailShelfGeo, mats.sycamoreDark);
  tailShelf.position.set(0, 0.03, 1.44);
  tailShelf.castShadow = true;
  root.add(tailShelf);

  // Carved bronze trim bar & dowel pins anchoring the horizontal tail shelf
  const tailBarGeo = new THREE.BoxGeometry(0.74, 0.024, 0.065);
  const tailPegGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.085, 6);
  geometries.push(tailBarGeo, tailPegGeo);
  const tailBar = new THREE.Mesh(tailBarGeo, mats.bronze);
  tailBar.position.set(0, 0.045, 0.32);
  tailShelf.add(tailBar);
  for (const px of [-0.26, 0, 0.26]) {
    const peg = new THREE.Mesh(tailPegGeo, mats.bronze);
    peg.position.set(px, 0.02, 0.32);
    tailShelf.add(peg);
  }

  // 7. Signature Vertical Tail-Fin Rudder (museum-accurate vertical stabilizer + hinge + beeswax seal)
  const rudderGroup = new THREE.Group();
  rudderGroup.position.set(0, -0.02, 1.54);
  root.add(rudderGroup);

  const finShape = new THREE.Shape();
  finShape.moveTo(-0.34, 0.18);
  finShape.lineTo(0.48, 0.25);
  finShape.quadraticCurveTo(0.58, -0.26, 0.26, -0.74);
  finShape.lineTo(-0.26, -0.48);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.016,
    bevelSegments: 2,
  });
  finGeo.center();
  finGeo.rotateY(Math.PI / 2);
  geometries.push(finGeo);

  const finMat = mats.sycamoreDark.clone();
  localMaterials.push(finMat);
  const finMesh = new THREE.Mesh(finGeo, finMat);
  finMesh.position.set(0, -0.24, 0.06);
  finMesh.castShadow = true;
  rudderGroup.add(finMesh);

  // Carved bronze hinge pintle straps & vertical pin
  const pinGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.42, 10);
  const strapPlateGeo = new THREE.BoxGeometry(0.09, 0.06, 0.24);
  geometries.push(pinGeo, strapPlateGeo);
  const pinMesh = new THREE.Mesh(pinGeo, mats.bronze);
  pinMesh.position.set(0, -0.05, -0.11);
  const topStrap = new THREE.Mesh(strapPlateGeo, mats.bronze);
  topStrap.position.set(0, 0.05, -0.05);
  const botStrap = new THREE.Mesh(strapPlateGeo, mats.bronze);
  botStrap.position.set(0, -0.18, -0.05);
  rudderGroup.add(pinMesh, topStrap, botStrap);

  // Beeswax seal collar + organic wax drip beads (from Chapter 1_2 workshop)
  const waxGeo = new THREE.CylinderGeometry(0.11, 0.135, 0.13, 14);
  const dripGeo = new THREE.SphereGeometry(0.032, 8, 8);
  geometries.push(waxGeo, dripGeo);
  const waxMat = mats.wax.clone();
  localMaterials.push(waxMat);
  const waxCollar = new THREE.Mesh(waxGeo, waxMat);
  waxCollar.position.set(0, 0.055, 0);
  rudderGroup.add(waxCollar);

  for (let d = 0; d < 3; d++) {
    const drip = new THREE.Mesh(dripGeo, waxMat);
    const a = d * 2.1 + 0.4;
    drip.position.set(Math.cos(a) * 0.115, -0.015 - d * 0.025, Math.sin(a) * 0.115);
    drip.scale.set(0.85, 1.45, 0.85);
    rudderGroup.add(drip);
  }

  let inspectTimer = 0;
  let smoothedWingFlex = 0;
  let smoothedTailTrim = 0;

  const updateBatchedTrails = (
    time: number,
    rudderAngle: number,
    wingAngle: number,
    surgeTimer: number,
    horusTrailIntensity: number,
    trailScaleZ: number
  ) => {
    const surgeAmp = (surgeTimer > 0 ? 1.38 : 1.0) + horusTrailIntensity * 0.65;
    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
      const side = sideIdx === 0 ? -1 : 1;
      const xCenter = side * 3.2;
      const baseVertex = sideIdx * TRAIL_VERTS_PER_SIDE;
      for (let s = 0; s <= trailSegs; s++) {
        const t = s / trailSegs;
        const z = 0.16 + t * 3.8 * trailScaleZ;
        const halfW = 0.075 * (1 - t * 0.9) * surgeAmp;
        const swayX = -rudderAngle * t * t * 1.4 + Math.sin(time * 8 + t * 5 + side) * 0.045 * t;
        const swayY = 0.18 - wingAngle * t * 0.75 + Math.cos(time * 7 + t * 4) * 0.03 * t;
        const v0 = (baseVertex + s * 2) * 3;
        const v1 = v0 + 3;
        trailPositions[v0 + 0] = xCenter - halfW + swayX;
        trailPositions[v0 + 1] = swayY;
        trailPositions[v0 + 2] = z;
        trailPositions[v1 + 0] = xCenter + halfW + swayX;
        trailPositions[v1 + 1] = swayY;
        trailPositions[v1 + 2] = z;
      }
    }
    trailPosAttr.needsUpdate = true;
  };

  return {
    root,
    wingGroup,
    leftWing,
    rightWing,
    rudderGroup,
    ballastRing,
    waxCollar,
    triggerInspectPulse: () => {
      inspectTimer = 1.45;
    },
    highlightNode: (node) => {
      const resetMat = (m: THREE.Material, tintHex?: number) => {
        if (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhysicalMaterial) {
          m.emissive.setHex(tintHex ?? 0x000000);
          m.emissiveIntensity = tintHex ? 0.22 : 0;
        }
      };
      resetMat(leftWing.material);
      resetMat(rightWing.material);
      resetMat(ballastRing.material);
      resetMat(finMesh.material);
      resetMat(waxCollar.material);

      if (node === 'wing') {
        resetMat(leftWing.material, 0xc8964a);
        resetMat(rightWing.material, 0xc8964a);
      } else if (node === 'weight') {
        resetMat(ballastRing.material, 0xd89f48);
      } else if (node === 'fin') {
        resetMat(finMesh.material, 0xc8964a);
        resetMat(waxCollar.material, 0xd8a84e);
      }
    },
    updateVisuals: (time, dt, rudderAngle, wingAngle, surgeTimer, speed = 26, horusTrailIntensity = 0) => {
      // Verlet linen saddle ribbons + wingtip telltales react to yaw, pitch, flex & airspeed
      if (dt > 0) {
        const latForce = -rudderAngle * (6.5 + speed * 0.06);
        const vertForce = -wingAngle * 5.0 + (surgeTimer > 0 ? 3.5 : 0);
        const effSpeed = Math.max(8, speed);
        const tipFlexOffset = Math.sin(leftWing.rotation.z) * 3.0;
        const tipPitchOffset = -Math.sin(wingGroup.rotation.x) * 0.12;
        stepVerletRibbon(ribbonL, dt, -0.34, 0.14, 0.12, latForce, vertForce, effSpeed, time, 0.2);
        stepVerletRibbon(ribbonR, dt, 0.34, 0.14, 0.12, latForce, vertForce, effSpeed, time, 1.9);
        stepVerletRibbon(
          tipRibbonL,
          dt,
          -3.14,
          0.16 + tipFlexOffset,
          -0.02 + tipPitchOffset,
          latForce * 1.18,
          vertForce - tipFlexOffset * 2.4,
          effSpeed * 1.08,
          time,
          { phaseOffset: 0.9, flutterScale: 1.18 }
        );
        stepVerletRibbon(
          tipRibbonR,
          dt,
          3.14,
          0.16 + tipFlexOffset,
          -0.02 + tipPitchOffset,
          latForce * 1.18,
          vertForce - tipFlexOffset * 2.4,
          effSpeed * 1.08,
          time,
          { phaseOffset: 2.7, flutterScale: 1.18 }
        );
        writeRibbonStrip(ribbonL, ribbonPositions, 0.03, 0);
        writeRibbonStrip(ribbonR, ribbonPositions, 0.03, RIBBON_STRIDE);
        writeRibbonStrip(tipRibbonL, ribbonPositions, 0.022, RIBBON_STRIDE * 2, 0.82);
        writeRibbonStrip(tipRibbonR, ribbonPositions, 0.022, RIBBON_STRIDE * 3, 0.82);
        ribbonPosAttr.needsUpdate = true;
      }

      if (inspectTimer > 0) {
        inspectTimer = Math.max(0, inspectTimer - dt);
        const phase = (1.45 - inspectTimer) * 5.2;
        const flap = Math.sin(phase) * 0.22 * (inspectTimer / 1.45);
        leftWing.rotation.z = 0.045 + flap;
        rightWing.rotation.z = -0.045 - flap;
        rudderGroup.rotation.y = Math.sin(phase * 1.4) * 0.42 * (inspectTimer / 1.45);
        wingGroup.rotation.x = Math.cos(phase) * 0.12 * (inspectTimer / 1.45);
        trailMesh.visible = false;
        return;
      }

      const breath = Math.sin(time * 2.1) * 0.015;
      const surgeFlap = surgeTimer > 0 ? Math.sin(surgeTimer * 26) * 0.15 : 0;
      const targetFlex = THREE.MathUtils.clamp(
        (speed - 22) * 0.00042 + (surgeTimer > 0 ? 0.048 : 0) - wingAngle * 0.08,
        -0.05,
        0.095
      );
      const damp = 1 - Math.exp(-9.5 * Math.max(0.001, dt));
      smoothedWingFlex = THREE.MathUtils.lerp(smoothedWingFlex, targetFlex, damp);
      smoothedTailTrim = THREE.MathUtils.lerp(smoothedTailTrim, -wingAngle * 0.24, damp);

      leftWing.rotation.z = 0.045 + breath + surgeFlap + smoothedWingFlex;
      rightWing.rotation.z = -0.045 - breath - surgeFlap - smoothedWingFlex;
      wingGroup.rotation.x = wingAngle * 0.4;
      tailShelf.rotation.x = smoothedTailTrim;
      rudderGroup.rotation.y = rudderAngle;

      // Dynamic wingtip ribbon: dusty ochre wake -> pure-air Horus gold stream during surges/catapults/dodges
      const speedNorm = THREE.MathUtils.clamp((speed - 16) / 145, 0.08, 1.35);
      const horusMix = THREE.MathUtils.clamp(
        Math.max(horusTrailIntensity, surgeTimer > 0 ? 0.75 : 0),
        0,
        1
      );
      trailMat.color.setHex(0xdcc5a1).lerp(horusTrailColor, horusMix);
      trailMat.opacity = THREE.MathUtils.clamp(
        (surgeTimer > 0 ? 0.26 : 0.06 + speedNorm * 0.12) + horusMix * 0.26,
        0.04,
        0.54
      );
      trailMesh.visible = true;
      const trailScaleZ = 0.7 + speedNorm * 0.6 + (surgeTimer > 0 ? 0.35 : 0) + horusMix * 0.85;
      updateBatchedTrails(time, rudderAngle, wingAngle, surgeTimer, horusMix, trailScaleZ);
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      localMaterials.forEach((m) => m.dispose());
    },
  };
}
