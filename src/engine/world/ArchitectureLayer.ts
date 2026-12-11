import * as THREE from 'three';
import {
  buildRibbonBatchIndices,
  createVerletRibbon,
  stepVerletRibbon,
  writeRibbonStrip,
} from '../../game/verletRibbon';
import { ProceduralMaterialSet } from './materials';
import { groundHeightAt, nileCenterX } from './NatureLayer';

export interface ArchitectureLayerHandle {
  root: THREE.Group;
  menuPylonGroup: THREE.Group;
  courtyardGroup: THREE.Group;
  memphisGroup: THREE.Group;
  boatsGroup: THREE.Group;
  setMode: (mode: 'menu' | 'dawn' | 'duat' | 'memphis' | 'set') => void;
  update: (time: number, camera?: THREE.Camera) => void;
  dispose: () => void;
}

const _dummy = new THREE.Object3D();

function createFeluccaBoat(
  mats: ProceduralMaterialSet,
  geometries: THREE.BufferGeometry[]
): THREE.Group {
  const boat = new THREE.Group();
  const hullGeo = new THREE.CylinderGeometry(1.15, 0.85, 8.2, 8);
  hullGeo.rotateX(Math.PI / 2);
  hullGeo.scale(1.12, 0.48, 1);
  const thwartGeo = new THREE.BoxGeometry(2.05, 0.14, 0.42);
  const prowGeo = new THREE.ConeGeometry(1.12, 3.0, 4);
  prowGeo.rotateX(-Math.PI / 2);
  prowGeo.rotateZ(Math.PI / 4);
  const stemFinialGeo = new THREE.CylinderGeometry(0.1, 0.22, 1.35, 6);
  const rudderGeo = new THREE.BoxGeometry(0.14, 1.45, 0.85);
  const mastGeo = new THREE.CylinderGeometry(0.11, 0.15, 7.6, 8);
  const yardarmGeo = new THREE.CylinderGeometry(0.06, 0.08, 6.9, 6);
  const shroudGeo = new THREE.CylinderGeometry(0.025, 0.025, 6.2, 4);
  const awningRoofGeo = new THREE.BoxGeometry(2.15, 0.08, 2.35);
  const awningPostGeo = new THREE.CylinderGeometry(0.045, 0.055, 1.35, 5);
  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0);
  sailShape.lineTo(0, 5.45);
  sailShape.quadraticCurveTo(2.4, 3.8, 4.35, 1.05);
  sailShape.quadraticCurveTo(2.1, 0.25, 0, 0);
  sailShape.closePath();
  const sailGeo = new THREE.ShapeGeometry(sailShape, 10);
  geometries.push(
    hullGeo,
    thwartGeo,
    prowGeo,
    stemFinialGeo,
    rudderGeo,
    mastGeo,
    yardarmGeo,
    shroudGeo,
    awningRoofGeo,
    awningPostGeo,
    sailGeo
  );

  const hull = new THREE.Mesh(hullGeo, mats.sycamoreDark);
  hull.position.y = 0.22;
  hull.castShadow = true;
  boat.add(hull);

  for (const tz of [-2.4, -0.4, 1.6]) {
    const thwart = new THREE.Mesh(thwartGeo, mats.sycamore);
    thwart.position.set(0, 0.56, tz);
    boat.add(thwart);
  }

  const prow = new THREE.Mesh(prowGeo, mats.sycamore);
  prow.position.set(0, 0.45, -5.2);
  prow.scale.set(1, 0.52, 1);
  const stemFinial = new THREE.Mesh(stemFinialGeo, mats.bronze);
  stemFinial.position.set(0, 1.02, -6.15);
  stemFinial.rotation.x = 0.28;
  const sternRudder = new THREE.Mesh(rudderGeo, mats.sycamoreDark);
  sternRudder.position.set(0, -0.08, 4.4);
  boat.add(prow, stemFinial, sternRudder);

  const mast = new THREE.Mesh(mastGeo, mats.sycamoreDark);
  mast.position.set(0, 4.05, -0.5);
  boat.add(mast);

  const yardarm = new THREE.Mesh(yardarmGeo, mats.sycamore);
  yardarm.position.set(0, 4.65, 1.45);
  yardarm.rotation.x = 0.72;
  boat.add(yardarm);

  for (const side of [-1, 1]) {
    const shroud = new THREE.Mesh(shroudGeo, mats.sycamoreDark);
    shroud.position.set(side * 0.48, 3.65, -0.45);
    shroud.rotation.z = side * 0.14;
    boat.add(shroud);
  }

  const awningRoof = new THREE.Mesh(awningRoofGeo, mats.linenSail);
  awningRoof.position.set(0, 1.82, 2.55);
  boat.add(awningRoof);
  for (const ax of [-0.95, 0.95]) {
    for (const az of [1.6, 3.5]) {
      const post = new THREE.Mesh(awningPostGeo, mats.sycamore);
      post.position.set(ax, 1.15, az);
      boat.add(post);
    }
  }

  const sail = new THREE.Mesh(sailGeo, mats.linenSail);
  sail.position.set(0, 1.5, -0.4);
  sail.rotation.y = Math.PI / 2;
  sail.castShadow = true;
  boat.add(sail);

  return boat;
}

interface BrazierSharedAssets {
  standGeo: THREE.CylinderGeometry;
  collarGeo: THREE.CylinderGeometry;
  bowlGeo: THREE.CylinderGeometry;
  rimGeo: THREE.TorusGeometry;
  ashGeo: THREE.IcosahedronGeometry;
  ashMat: THREE.MeshStandardMaterial;
}

function getBrazierAssets(
  geometries: THREE.BufferGeometry[],
  localMaterials: THREE.Material[]
): BrazierSharedAssets {
  const standGeo = new THREE.CylinderGeometry(0.36, 0.58, 2.2, 8);
  const collarGeo = new THREE.CylinderGeometry(0.48, 0.42, 0.26, 8);
  const bowlGeo = new THREE.CylinderGeometry(0.95, 0.45, 0.65, 10);
  const rimGeo = new THREE.TorusGeometry(0.95, 0.085, 6, 14);
  rimGeo.rotateX(Math.PI / 2);
  const ashGeo = new THREE.IcosahedronGeometry(0.56, 0);
  const ashMat = new THREE.MeshStandardMaterial({
    color: 0x26211c,
    roughness: 0.96,
    metalness: 0.0,
    flatShading: true,
  });
  geometries.push(standGeo, collarGeo, bowlGeo, rimGeo, ashGeo);
  localMaterials.push(ashMat);
  return { standGeo, collarGeo, bowlGeo, rimGeo, ashGeo, ashMat };
}

/**
 * Weathered bronze charcoal-basket without emissive flame or bloom halos.
 * Smoke plumes are instanced softly above watchtowers instead of bright fires.
 */
function createStoneBrazier(
  mats: ProceduralMaterialSet,
  shared: BrazierSharedAssets
): THREE.Group {
  const g = new THREE.Group();
  const stand = new THREE.Mesh(shared.standGeo, mats.limestoneDark);
  stand.position.y = 1.1;
  const collar = new THREE.Mesh(shared.collarGeo, mats.limestone);
  collar.position.y = 2.08;
  const bowl = new THREE.Mesh(shared.bowlGeo, mats.bronze);
  bowl.position.y = 2.4;
  const rim = new THREE.Mesh(shared.rimGeo, mats.bronze);
  rim.position.y = 2.72;
  const ash = new THREE.Mesh(shared.ashGeo, shared.ashMat);
  ash.position.y = 2.68;
  ash.scale.set(1.24, 0.44, 1.24);

  g.add(stand, collar, bowl, rim, ash);
  return g;
}

/**
 * Authentic swaying kerosene lantern hanging on a timber gallows in the Saqqara courtyard.
 * Canon Bloom Budget Slot #1: ONLY emissive element permitted in Chapter 1 / Menu courtyard.
 */
function createKeroseneLantern(
  mats: ProceduralMaterialSet,
  geometries: THREE.BufferGeometry[],
  localMaterials: THREE.Material[]
): { postGroup: THREE.Group; pivotGroup: THREE.Group; wickMat: THREE.MeshStandardMaterial } {
  const postGroup = new THREE.Group();

  const poleGeo = new THREE.CylinderGeometry(0.11, 0.14, 5.2, 7);
  const postCollarGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.18, 8);
  const armGeo = new THREE.BoxGeometry(1.7, 0.14, 0.14);
  const braceGeo = new THREE.BoxGeometry(0.85, 0.1, 0.1);
  const chainGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.72, 5);
  const bailRingGeo = new THREE.TorusGeometry(0.1, 0.022, 6, 12);
  const ventCollarGeo = new THREE.CylinderGeometry(0.12, 0.17, 0.16, 8);
  const capGeo = new THREE.ConeGeometry(0.35, 0.28, 8);
  const guardStrutGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.62, 5);
  const baseGeo = new THREE.CylinderGeometry(0.28, 0.22, 0.26, 8);
  const reservoirGeo = new THREE.CylinderGeometry(0.24, 0.14, 0.16, 8);
  const glassGeo = new THREE.CylinderGeometry(0.21, 0.18, 0.48, 10);
  const wickGeo = new THREE.SphereGeometry(0.08, 8, 6);
  geometries.push(
    poleGeo,
    postCollarGeo,
    armGeo,
    braceGeo,
    chainGeo,
    bailRingGeo,
    ventCollarGeo,
    capGeo,
    guardStrutGeo,
    baseGeo,
    reservoirGeo,
    glassGeo,
    wickGeo
  );

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xead4a8,
    roughness: 0.65,
    metalness: 0.05,
    transparent: true,
    opacity: 0.45,
  });
  // Strictly controlled Chapter 1 Emissive Slot #1 (kerosene wick)
  const wickMat = new THREE.MeshStandardMaterial({
    color: 0xffd388,
    emissive: new THREE.Color(0xff9c2e),
    emissiveIntensity: 1.5,
    roughness: 0.6,
  });
  localMaterials.push(glassMat, wickMat);

  const pole = new THREE.Mesh(poleGeo, mats.sycamoreDark);
  pole.position.y = 2.6;
  pole.castShadow = true;

  const postCollar = new THREE.Mesh(postCollarGeo, mats.bronze);
  postCollar.position.set(0, 5.05, 0);

  const arm = new THREE.Mesh(armGeo, mats.sycamoreDark);
  arm.position.set(0.75, 5.1, 0);
  arm.castShadow = true;

  const brace = new THREE.Mesh(braceGeo, mats.sycamoreDark);
  brace.position.set(0.38, 4.7, 0);
  brace.rotation.z = Math.PI / 4;

  const pivotGroup = new THREE.Group();
  pivotGroup.position.set(1.48, 5.05, 0);

  const chain = new THREE.Mesh(chainGeo, mats.bronze);
  chain.position.y = -0.36;

  const bailRing = new THREE.Mesh(bailRingGeo, mats.bronze);
  bailRing.position.y = -0.74;

  const ventCollar = new THREE.Mesh(ventCollarGeo, mats.bronze);
  ventCollar.position.y = -0.82;

  const cap = new THREE.Mesh(capGeo, mats.bronze);
  cap.position.y = -0.96;

  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.position.y = -1.26;

  const wick = new THREE.Mesh(wickGeo, wickMat);
  wick.position.y = -1.28;
  wick.scale.set(0.85, 1.35, 0.85);

  const base = new THREE.Mesh(baseGeo, mats.bronze);
  base.position.y = -1.56;

  const reservoir = new THREE.Mesh(reservoirGeo, mats.bronze);
  reservoir.position.y = -1.72;

  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const strut = new THREE.Mesh(guardStrutGeo, mats.bronze);
    strut.position.set(Math.cos(ang) * 0.25, -1.25, Math.sin(ang) * 0.25);
    pivotGroup.add(strut);
  }

  pivotGroup.add(chain, bailRing, ventCollar, cap, glass, wick, base, reservoir);
  postGroup.add(pole, postCollar, arm, brace, pivotGroup);

  return { postGroup, pivotGroup, wickMat };
}

function createStepPyramidLOD(
  mats: ProceduralMaterialSet,
  geometries: THREE.BufferGeometry[]
): THREE.LOD {
  const lod = new THREE.LOD();

  const high = new THREE.Group();
  const basePlinthGeo = new THREE.BoxGeometry(62, 2.4, 54);
  const nicheGeo = new THREE.BoxGeometry(10, 7.2, 6.5);
  const buttressGeo = new THREE.BoxGeometry(4.4, 6.2, 4.4);
  geometries.push(basePlinthGeo, nicheGeo, buttressGeo);

  const basePlinth = new THREE.Mesh(basePlinthGeo, mats.limestoneDark);
  basePlinth.position.y = 1.2;
  basePlinth.receiveShadow = true;
  high.add(basePlinth);

  const tiers = [
    { w: 58, h: 8.5, d: 50, y: 6.2 },
    { w: 49, h: 7.5, d: 42, y: 13.8 },
    { w: 41, h: 7.0, d: 35, y: 20.6 },
    { w: 33, h: 6.5, d: 28, y: 26.8 },
    { w: 25, h: 6.0, d: 21, y: 32.5 },
    { w: 17, h: 5.5, d: 14, y: 37.8 },
  ];
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    const geo = new THREE.BoxGeometry(t.w, t.h, t.d);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, i % 2 === 0 ? mats.limestone : mats.limestoneDark);
    mesh.position.y = t.y;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    high.add(mesh);
  }

  const mortuaryNiche = new THREE.Mesh(nicheGeo, mats.limestoneDark);
  mortuaryNiche.position.set(0, 4.2, 26.5);
  high.add(mortuaryNiche);

  const wallSideGeo = new THREE.BoxGeometry(3.2, 5.5, 78);
  const wallFrontGeo = new THREE.BoxGeometry(82, 5.5, 3.2);
  geometries.push(wallSideGeo, wallFrontGeo);
  const wEast = new THREE.Mesh(wallSideGeo, mats.limestoneDark);
  wEast.position.set(41, 2.5, 0);
  const wWest = new THREE.Mesh(wallSideGeo, mats.limestoneDark);
  wWest.position.set(-41, 2.5, 0);
  const wNorth = new THREE.Mesh(wallFrontGeo, mats.limestoneDark);
  wNorth.position.set(0, 2.5, -39);
  const wSouth = new THREE.Mesh(wallFrontGeo, mats.limestoneDark);
  wSouth.position.set(0, 2.5, 39);
  high.add(wEast, wWest, wNorth, wSouth);

  for (const bx of [-41, 41]) {
    for (const bz of [-39, 0, 39]) {
      const butt = new THREE.Mesh(buttressGeo, mats.limestone);
      butt.position.set(bx, 3.1, bz);
      high.add(butt);
    }
  }

  const low = new THREE.Group();
  const lowBaseGeo = new THREE.BoxGeometry(58, 19, 50);
  const lowTopGeo = new THREE.BoxGeometry(28, 19, 24);
  geometries.push(lowBaseGeo, lowTopGeo);
  const lowBase = new THREE.Mesh(lowBaseGeo, mats.limestone);
  lowBase.position.y = 9.5;
  const lowTop = new THREE.Mesh(lowTopGeo, mats.limestoneDark);
  lowTop.position.y = 28;
  low.add(lowBase, lowTop);

  lod.addLevel(high, 0);
  lod.addLevel(low, 170);
  return lod;
}

function createMudbrickShrineLOD(
  mats: ProceduralMaterialSet,
  geometries: THREE.BufferGeometry[],
  localMaterials: THREE.Material[]
): THREE.LOD {
  const lod = new THREE.LOD();
  const high = new THREE.Group();
  const plinthGeo = new THREE.BoxGeometry(8.8, 0.85, 7.8);
  const bodyGeo = new THREE.BoxGeometry(7.2, 4.4, 6.2);
  const pilasterGeo = new THREE.BoxGeometry(0.75, 4.5, 0.45);
  const cavettoGeo = new THREE.BoxGeometry(7.6, 0.36, 6.6);
  const corniceGeo = new THREE.BoxGeometry(8.1, 0.55, 7.1);
  const lintelGeo = new THREE.BoxGeometry(3.5, 0.52, 1.1);
  const solarBarGeo = new THREE.CylinderGeometry(0.24, 0.24, 2.2, 8);
  solarBarGeo.rotateZ(Math.PI / 2);
  const doorRecessGeo = new THREE.BoxGeometry(2.1, 3.1, 0.8);
  const lowShrineGeo = new THREE.BoxGeometry(8.0, 5.4, 7.0);
  const recessMat = new THREE.MeshStandardMaterial({ color: 0x1a120a, roughness: 0.95 });
  geometries.push(
    plinthGeo,
    bodyGeo,
    pilasterGeo,
    cavettoGeo,
    corniceGeo,
    lintelGeo,
    solarBarGeo,
    doorRecessGeo,
    lowShrineGeo
  );
  localMaterials.push(recessMat);

  const plinth = new THREE.Mesh(plinthGeo, mats.limestoneDark);
  plinth.position.y = 0.42;
  plinth.receiveShadow = true;

  const body = new THREE.Mesh(bodyGeo, mats.mudbrick);
  body.position.y = 2.85;
  body.castShadow = true;
  body.receiveShadow = true;

  const pilL = new THREE.Mesh(pilasterGeo, mats.limestone);
  pilL.position.set(-2.6, 2.85, 3.15);
  const pilR = new THREE.Mesh(pilasterGeo, mats.limestone);
  pilR.position.set(2.6, 2.85, 3.15);

  const cavetto = new THREE.Mesh(cavettoGeo, mats.limestoneDark);
  cavetto.position.y = 5.08;

  const cornice = new THREE.Mesh(corniceGeo, mats.limestone);
  cornice.position.y = 5.5;
  cornice.castShadow = true;

  const lintel = new THREE.Mesh(lintelGeo, mats.sycamoreDark);
  lintel.position.set(0, 3.75, 3.08);

  const solarBar = new THREE.Mesh(solarBarGeo, mats.bronze);
  solarBar.position.set(0, 3.82, 3.45);

  const door = new THREE.Mesh(doorRecessGeo, recessMat);
  door.position.set(0, 1.9, 2.95);

  high.add(plinth, body, pilL, pilR, cavetto, cornice, lintel, solarBar, door);

  const low = new THREE.Mesh(lowShrineGeo, mats.mudbrick);
  low.position.y = 2.7;

  lod.addLevel(high, 0);
  lod.addLevel(low, 130);
  return lod;
}

function createRuinedColonnadeLOD(
  mats: ProceduralMaterialSet,
  geometries: THREE.BufferGeometry[]
): THREE.LOD {
  const lod = new THREE.LOD();
  const high = new THREE.Group();
  const baseGeo = new THREE.CylinderGeometry(1.18, 1.38, 0.72, 10);
  const shaftFullGeo = new THREE.CylinderGeometry(0.75, 0.94, 9.2, 10);
  const capGeo = new THREE.CylinderGeometry(1.52, 0.78, 1.45, 10);
  const abacusGeo = new THREE.BoxGeometry(2.6, 0.45, 2.6);
  const shaftBrokenGeo = new THREE.CylinderGeometry(0.84, 0.94, 5.2, 10);
  const drumGeo = new THREE.CylinderGeometry(0.85, 0.9, 2.3, 10);
  const architraveGeo = new THREE.BoxGeometry(7.8, 1.15, 2.1);
  const lowPillarGeo = new THREE.BoxGeometry(1.8, 11.4, 1.8);
  geometries.push(
    baseGeo,
    shaftFullGeo,
    capGeo,
    abacusGeo,
    shaftBrokenGeo,
    drumGeo,
    architraveGeo,
    lowPillarGeo
  );

  const b1 = new THREE.Mesh(baseGeo, mats.limestoneDark);
  b1.position.set(-3.0, 0.36, 0);
  const s1 = new THREE.Mesh(shaftFullGeo, mats.limestone);
  s1.position.set(-3.0, 5.2, 0);
  s1.castShadow = true;
  const c1 = new THREE.Mesh(capGeo, mats.limestoneDark);
  c1.position.set(-3.0, 10.35, 0);
  const ab1 = new THREE.Mesh(abacusGeo, mats.limestone);
  ab1.position.set(-3.0, 11.15, 0);

  const b2 = new THREE.Mesh(baseGeo, mats.limestoneDark);
  b2.position.set(3.0, 0.36, 0);
  const s2 = new THREE.Mesh(shaftFullGeo, mats.limestone);
  s2.position.set(3.0, 5.2, 0);
  s2.castShadow = true;
  const c2 = new THREE.Mesh(capGeo, mats.limestoneDark);
  c2.position.set(3.0, 10.35, 0);
  const ab2 = new THREE.Mesh(abacusGeo, mats.limestone);
  ab2.position.set(3.0, 11.15, 0);

  const architrave = new THREE.Mesh(architraveGeo, mats.limestoneDark);
  architrave.position.set(0, 11.85, 0);
  architrave.castShadow = true;

  const b3 = new THREE.Mesh(baseGeo, mats.limestoneDark);
  b3.position.set(8.6, 0.36, 1.4);
  const s3 = new THREE.Mesh(shaftBrokenGeo, mats.limestone);
  s3.position.set(8.6, 3.1, 1.4);
  s3.castShadow = true;

  const fallenDrum = new THREE.Mesh(drumGeo, mats.limestone);
  fallenDrum.position.set(10.8, 0.85, 3.4);
  fallenDrum.rotation.z = Math.PI / 2;
  fallenDrum.rotation.y = 0.55;
  fallenDrum.castShadow = true;

  high.add(b1, s1, c1, ab1, b2, s2, c2, ab2, architrave, b3, s3, fallenDrum);

  const low = new THREE.Group();
  const lp1 = new THREE.Mesh(lowPillarGeo, mats.limestone);
  lp1.position.set(-3.0, 5.7, 0);
  const lp2 = new THREE.Mesh(lowPillarGeo, mats.limestone);
  lp2.position.set(3.0, 5.7, 0);
  const lArch = new THREE.Mesh(architraveGeo, mats.limestoneDark);
  lArch.position.set(0, 11.6, 0);
  low.add(lp1, lp2, lArch);

  lod.addLevel(high, 0);
  lod.addLevel(low, 130);
  return lod;
}

function createNileShadufQuay(
  mats: ProceduralMaterialSet,
  geometries: THREE.BufferGeometry[]
): THREE.Group {
  const g = new THREE.Group();

  const step1Geo = new THREE.BoxGeometry(6.8, 1.1, 9.5);
  const copingGeo = new THREE.BoxGeometry(0.65, 0.28, 9.6);
  const step2Geo = new THREE.BoxGeometry(4.4, 1.1, 7.6);
  const bollardGeo = new THREE.CylinderGeometry(0.28, 0.34, 1.05, 8);
  const postGeo = new THREE.CylinderGeometry(0.22, 0.28, 3.85, 8);
  const axleGeo = new THREE.CylinderGeometry(0.11, 0.11, 3.0, 6);
  axleGeo.rotateX(Math.PI / 2);
  const pivotGeo = new THREE.CylinderGeometry(0.11, 0.14, 7.4, 8);
  pivotGeo.rotateZ(Math.PI / 2);
  const counterGeo = new THREE.DodecahedronGeometry(0.62, 0);
  const collarGeo = new THREE.TorusGeometry(0.24, 0.055, 6, 10);
  const ropeGeo = new THREE.CylinderGeometry(0.04, 0.04, 2.2, 6);
  const bucketGeo = new THREE.CylinderGeometry(0.35, 0.21, 0.58, 10);
  const bucketRimGeo = new THREE.TorusGeometry(0.35, 0.04, 6, 12);
  bucketRimGeo.rotateX(Math.PI / 2);
  const bucketBailGeo = new THREE.TorusGeometry(0.3, 0.025, 5, 10, Math.PI);
  geometries.push(
    step1Geo,
    copingGeo,
    step2Geo,
    bollardGeo,
    postGeo,
    axleGeo,
    pivotGeo,
    counterGeo,
    collarGeo,
    ropeGeo,
    bucketGeo,
    bucketRimGeo,
    bucketBailGeo
  );

  const step1 = new THREE.Mesh(step1Geo, mats.limestoneDark);
  step1.position.set(0, 0.4, 0);
  step1.receiveShadow = true;
  const coping = new THREE.Mesh(copingGeo, mats.limestone);
  coping.position.set(-3.15, 1.05, 0);
  const step2 = new THREE.Mesh(step2Geo, mats.limestone);
  step2.position.set(1.2, 1.45, 0);
  step2.receiveShadow = true;

  const bollard = new THREE.Mesh(bollardGeo, mats.limestoneDark);
  bollard.position.set(-2.2, 1.4, -3.4);

  const pillarL = new THREE.Mesh(postGeo, mats.mudbrick);
  pillarL.position.set(1.4, 3.2, -1.3);
  const pillarR = new THREE.Mesh(postGeo, mats.mudbrick);
  pillarR.position.set(1.4, 3.2, 1.3);
  const axle = new THREE.Mesh(axleGeo, mats.sycamoreDark);
  axle.position.set(1.4, 4.7, 0);

  const armGroup = new THREE.Group();
  armGroup.position.set(1.4, 4.7, 0);
  armGroup.rotation.z = -0.18;

  const arm = new THREE.Mesh(pivotGeo, mats.sycamoreDark);
  arm.position.set(-0.9, 0, 0);
  const fulcrumCollar = new THREE.Mesh(collarGeo, mats.sycamore);
  fulcrumCollar.rotation.y = Math.PI / 2;
  const counterCollar = new THREE.Mesh(collarGeo, mats.sycamore);
  counterCollar.position.set(2.35, 0, 0);
  counterCollar.rotation.y = Math.PI / 2;
  const counterweight = new THREE.Mesh(counterGeo, mats.limestoneDark);
  counterweight.position.set(2.75, -0.1, 0);
  const rope = new THREE.Mesh(ropeGeo, mats.sycamore);
  rope.position.set(-4.3, -1.1, 0);
  const bucketBail = new THREE.Mesh(bucketBailGeo, mats.bronze);
  bucketBail.position.set(-4.3, -2.02, 0);
  const bucket = new THREE.Mesh(bucketGeo, mats.bronze);
  bucket.position.set(-4.3, -2.28, 0);
  const bucketRim = new THREE.Mesh(bucketRimGeo, mats.bronze);
  bucketRim.position.set(-4.3, -2.0, 0);

  armGroup.add(arm, fulcrumCollar, counterCollar, counterweight, rope, bucketBail, bucket, bucketRim);
  armGroup.name = 'shadufArm';

  g.add(step1, coping, step2, bollard, pillarL, pillarR, axle, armGroup);
  return g;
}

export function buildArchitectureLayer(mats: ProceduralMaterialSet): ArchitectureLayerHandle {
  const root = new THREE.Group();
  root.name = 'ArchitectureLayer';
  const geometries: THREE.BufferGeometry[] = [];
  const localMaterials: THREE.Material[] = [];

  // 1. Saqqara Tomb Courtyard & Gate Pylon (MainMenu Centerpiece + 1_3 Launch Yard)
  const courtyardGroup = new THREE.Group();
  courtyardGroup.position.set(0, 0, 110);
  root.add(courtyardGroup);

  const floorGeo = new THREE.BoxGeometry(34, 0.8, 34);
  geometries.push(floorGeo);
  const floor = new THREE.Mesh(floorGeo, mats.limestone);
  floor.position.y = -0.35;
  floor.receiveShadow = true;
  courtyardGroup.add(floor);

  const menuPylonGroup = new THREE.Group();
  menuPylonGroup.position.set(0, 0, -14);
  courtyardGroup.add(menuPylonGroup);

  const towerGeo = new THREE.BoxGeometry(8.5, 18, 6.2);
  const towerCorniceGeo = new THREE.BoxGeometry(9.4, 1.1, 7.1);
  const lintelGeo = new THREE.BoxGeometry(28, 3.4, 6.6);
  const lintelCorniceGeo = new THREE.BoxGeometry(29.2, 0.95, 7.4);
  const sunDiscGeo = new THREE.CylinderGeometry(1.1, 1.1, 0.5, 16);
  const pylonWingShape = new THREE.Shape();
  pylonWingShape.moveTo(0, 0.45);
  pylonWingShape.quadraticCurveTo(2.4, 0.95, 5.1, 0.15);
  pylonWingShape.lineTo(4.2, -0.55);
  pylonWingShape.quadraticCurveTo(2.0, -0.25, 0, -0.42);
  pylonWingShape.closePath();
  const pylonWingGeo = new THREE.ExtrudeGeometry(pylonWingShape, {
    depth: 0.25,
    bevelEnabled: false,
  });
  const obPlinthGeo = new THREE.BoxGeometry(2.5, 1.2, 2.5);
  const obShaftGeo = new THREE.CylinderGeometry(0.55, 0.98, 11, 4);
  const obTipGeo = new THREE.ConeGeometry(0.55, 1.6, 4);
  const obLowGeo = new THREE.BoxGeometry(1.2, 12, 1.2);
  const pedestalGeo = new THREE.CylinderGeometry(2.1, 2.5, 1.4, 8);
  const pedestalCollarGeo = new THREE.TorusGeometry(2.15, 0.14, 6, 16);
  pedestalCollarGeo.rotateX(Math.PI / 2);
  const crateGeo = new THREE.BoxGeometry(1.8, 1.2, 1.4);
  const crateBraceGeo = new THREE.BoxGeometry(1.88, 0.24, 1.48);
  geometries.push(
    towerGeo,
    towerCorniceGeo,
    lintelGeo,
    lintelCorniceGeo,
    sunDiscGeo,
    pylonWingGeo,
    obPlinthGeo,
    obShaftGeo,
    obTipGeo,
    obLowGeo,
    pedestalGeo,
    pedestalCollarGeo,
    crateGeo,
    crateBraceGeo
  );

  const leftTower = new THREE.Mesh(towerGeo, mats.limestone);
  leftTower.position.set(-9.5, 9, 0);
  leftTower.castShadow = true;
  leftTower.receiveShadow = true;
  const leftCornice = new THREE.Mesh(towerCorniceGeo, mats.limestoneDark);
  leftCornice.position.set(-9.5, 18.45, 0);

  const rightTower = new THREE.Mesh(towerGeo, mats.limestone);
  rightTower.position.set(9.5, 9, 0);
  rightTower.castShadow = true;
  rightTower.receiveShadow = true;
  const rightCornice = new THREE.Mesh(towerCorniceGeo, mats.limestoneDark);
  rightCornice.position.set(9.5, 18.45, 0);

  const lintel = new THREE.Mesh(lintelGeo, mats.limestoneDark);
  lintel.position.set(0, 17.5, 0);
  lintel.castShadow = true;
  const lintelCornice = new THREE.Mesh(lintelCorniceGeo, mats.limestone);
  lintelCornice.position.set(0, 19.35, 0);

  const sunDisc = new THREE.Mesh(sunDiscGeo, mats.bronze);
  sunDisc.rotation.x = Math.PI / 2;
  sunDisc.position.set(0, 17.5, 3.4);
  const sunWingL = new THREE.Mesh(pylonWingGeo, mats.bronze);
  sunWingL.position.set(-0.95, 17.55, 3.32);
  sunWingL.scale.x = -1;
  const sunWingR = new THREE.Mesh(pylonWingGeo, mats.bronze);
  sunWingR.position.set(0.95, 17.55, 3.32);

  const lodNodes: THREE.LOD[] = [];

  const makeObeliskLOD = (xPos: number) => {
    const obeliskHigh = new THREE.Group();
    const obPlinth = new THREE.Mesh(obPlinthGeo, mats.limestone);
    obPlinth.position.y = 0.6;
    const obShaft = new THREE.Mesh(obShaftGeo, mats.limestoneDark);
    obShaft.position.y = 6.2;
    obShaft.rotation.y = Math.PI / 4;
    const obTip = new THREE.Mesh(obTipGeo, mats.bronze);
    obTip.position.y = 12.5;
    obTip.rotation.y = Math.PI / 4;
    obeliskHigh.add(obPlinth, obShaft, obTip);

    const obeliskLow = new THREE.Mesh(obLowGeo, mats.limestoneDark);
    obeliskLow.position.y = 6;

    const lod = new THREE.LOD();
    lod.addLevel(obeliskHigh, 0);
    lod.addLevel(obeliskLow, 90);
    lod.position.set(xPos, 0, 5.5);
    lodNodes.push(lod);
    return lod;
  };

  menuPylonGroup.add(
    leftTower,
    leftCornice,
    rightTower,
    rightCornice,
    lintel,
    lintelCornice,
    sunDisc,
    sunWingL,
    sunWingR,
    makeObeliskLOD(-15.5),
    makeObeliskLOD(15.5)
  );

  // Ceremonial Verlet-Simulated Linen Temple Pylon Banners (1 draw call, zero GC)
  const BANNER_NODES = 8;
  const BANNER_STRIDE = BANNER_NODES * 2 * 3;
  const pylonBannerL = createVerletRibbon(BANNER_NODES, 0.68, -6.1, 14.8, 3.25, '-y');
  const pylonBannerR = createVerletRibbon(BANNER_NODES, 0.68, 6.1, 14.8, 3.25, '-y');
  const bannerPositions = new Float32Array(2 * BANNER_STRIDE);
  const bannerGeo = new THREE.BufferGeometry();
  const bannerPosAttr = new THREE.BufferAttribute(bannerPositions, 3);
  bannerGeo.setAttribute('position', bannerPosAttr);
  bannerGeo.setIndex(buildRibbonBatchIndices(2, BANNER_NODES));
  writeRibbonStrip(pylonBannerL, bannerPositions, 0.42, 0, 0.35);
  writeRibbonStrip(pylonBannerR, bannerPositions, 0.42, BANNER_STRIDE, 0.35);
  bannerGeo.computeVertexNormals();

  const bannerBracketGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.05, 6);
  bannerBracketGeo.rotateZ(Math.PI / 2);
  geometries.push(bannerGeo, bannerBracketGeo);

  const bannerMat = mats.linenSail.clone();
  bannerMat.side = THREE.DoubleSide;
  localMaterials.push(bannerMat);

  const bracketL = new THREE.Mesh(bannerBracketGeo, mats.bronze);
  bracketL.position.set(-6.1, 14.82, 3.25);
  const bracketR = new THREE.Mesh(bannerBracketGeo, mats.bronze);
  bracketR.position.set(6.1, 14.82, 3.25);
  const pylonBannersMesh = new THREE.Mesh(bannerGeo, bannerMat);
  pylonBannersMesh.castShadow = true;
  pylonBannersMesh.frustumCulled = false;
  menuPylonGroup.add(bracketL, bracketR, pylonBannersMesh);

  const pedestal = new THREE.Mesh(pedestalGeo, mats.limestoneDark);
  pedestal.position.set(0, 0.7, 2);
  pedestal.receiveShadow = true;
  const pedestalCollar = new THREE.Mesh(pedestalCollarGeo, mats.bronze);
  pedestalCollar.position.set(0, 1.38, 2);
  courtyardGroup.add(pedestal, pedestalCollar);

  const crateInst = new THREE.InstancedMesh(crateGeo, mats.sycamoreDark, 4);
  const crateBraceInst = new THREE.InstancedMesh(crateBraceGeo, mats.sycamore, 4);
  crateInst.castShadow = true;
  for (let i = 0; i < 4; i++) {
    const cx = -11 + i * 2.3;
    const cy = 0.6;
    const cz = 8.2;
    const ry = (i - 1.5) * 0.25;
    _dummy.position.set(cx, cy, cz);
    _dummy.rotation.set(0, ry, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    crateInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(cx, cy + 0.36, cz);
    _dummy.updateMatrix();
    crateBraceInst.setMatrixAt(i, _dummy.matrix);
  }
  crateInst.instanceMatrix.needsUpdate = true;
  crateInst.computeBoundingSphere();
  crateBraceInst.instanceMatrix.needsUpdate = true;
  crateBraceInst.computeBoundingSphere();
  courtyardGroup.add(crateInst, crateBraceInst);

  // Swaying Kerosene Lantern above excavation crates (Canon Bloom Slot #1)
  const lantern = createKeroseneLantern(mats, geometries, localMaterials);
  lantern.postGroup.position.set(-7.6, 0, 6.2);
  lantern.postGroup.rotation.y = 0.28;
  courtyardGroup.add(lantern.postGroup);

  const brazierAssets = getBrazierAssets(geometries, localMaterials);
  const b1 = createStoneBrazier(mats, brazierAssets);
  b1.position.set(-4.8, 0, -9);
  const b2 = createStoneBrazier(mats, brazierAssets);
  b2.position.set(4.8, 0, -9);
  courtyardGroup.add(b1, b2);

  // Workshop Wooden Catalog Shelf (10-part archive shelf + rolled linen/papyrus scrolls + bronze plumb divider)
  const shelfGroup = new THREE.Group();
  shelfGroup.position.set(6.5, 0, -2); // World pos (6.5, 0, 108)
  shelfGroup.rotation.y = -0.34;
  const shelfSideGeo = new THREE.BoxGeometry(0.24, 4.6, 1.35);
  const shelfBackGeo = new THREE.BoxGeometry(3.2, 4.4, 0.14);
  const shelfPlankGeo = new THREE.BoxGeometry(3.2, 0.16, 1.3);
  const shelfDividerGeo = new THREE.BoxGeometry(0.14, 0.88, 1.24);
  const shelfPlinthGeo = new THREE.BoxGeometry(3.5, 0.35, 1.55);
  const scrollGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.92, 8);
  scrollGeo.rotateX(Math.PI / 2);
  const plumbArmGeo = new THREE.CylinderGeometry(0.035, 0.045, 0.62, 6);
  geometries.push(
    shelfSideGeo,
    shelfBackGeo,
    shelfPlankGeo,
    shelfDividerGeo,
    shelfPlinthGeo,
    scrollGeo,
    plumbArmGeo
  );

  const sPlinth = new THREE.Mesh(shelfPlinthGeo, mats.limestoneDark);
  sPlinth.position.y = 0.175;
  sPlinth.receiveShadow = true;
  const sSideL = new THREE.Mesh(shelfSideGeo, mats.sycamoreDark);
  sSideL.position.set(-1.55, 2.5, 0);
  sSideL.castShadow = true;
  const sSideR = new THREE.Mesh(shelfSideGeo, mats.sycamoreDark);
  sSideR.position.set(1.55, 2.5, 0);
  sSideR.castShadow = true;
  const sBack = new THREE.Mesh(shelfBackGeo, mats.sycamoreDark);
  sBack.position.set(0, 2.45, -0.62);
  sBack.receiveShadow = true;
  shelfGroup.add(sPlinth, sSideL, sSideR, sBack);

  // Rolled archival scrolls & bronze A-frame divider placed neatly inside archive bays
  for (const [sx, sy, sz] of [
    [-1.05, 1.65, 0.06],
    [-0.78, 1.65, 0.04],
    [0.82, 2.65, 0.08],
    [-0.65, 3.65, 0.02],
  ] as const) {
    const scroll = new THREE.Mesh(scrollGeo, mats.linenSail);
    scroll.position.set(sx, sy, sz);
    shelfGroup.add(scroll);
  }
  const plumbL = new THREE.Mesh(plumbArmGeo, mats.bronze);
  plumbL.position.set(0.68, 1.82, 0.14);
  plumbL.rotation.z = -0.35;
  const plumbR = new THREE.Mesh(plumbArmGeo, mats.bronze);
  plumbR.position.set(1.04, 1.82, 0.14);
  plumbR.rotation.z = 0.35;
  shelfGroup.add(plumbL, plumbR);

  const shelfPlankInst = new THREE.InstancedMesh(shelfPlankGeo, mats.sycamore, 5);
  shelfPlankInst.castShadow = true;
  shelfPlankInst.receiveShadow = true;
  const shelfDivInst = new THREE.InstancedMesh(shelfDividerGeo, mats.sycamoreDark, 4);
  for (let row = 0; row < 5; row++) {
    _dummy.position.set(0, 0.45 + row * 1.0, 0);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    shelfPlankInst.setMatrixAt(row, _dummy.matrix);
    if (row < 4) {
      _dummy.position.set(0, 0.95 + row * 1.0, 0);
      _dummy.updateMatrix();
      shelfDivInst.setMatrixAt(row, _dummy.matrix);
    }
  }
  shelfPlankInst.instanceMatrix.needsUpdate = true;
  shelfPlankInst.computeBoundingSphere();
  shelfDivInst.instanceMatrix.needsUpdate = true;
  shelfDivInst.computeBoundingSphere();
  shelfGroup.add(shelfPlankInst, shelfDivInst);
  courtyardGroup.add(shelfGroup);

  // 2. Distant Saqqara Step Pyramid Monument
  const stepPyramidGroup = new THREE.Group();
  const pyrX = -126;
  const pyrZ = 38;
  stepPyramidGroup.position.set(pyrX, groundHeightAt(pyrX, pyrZ) - 1.0, pyrZ);
  stepPyramidGroup.rotation.y = 0.22;
  const stepPyramidLod = createStepPyramidLOD(mats, geometries);
  lodNodes.push(stepPyramidLod);
  stepPyramidGroup.add(stepPyramidLod);
  root.add(stepPyramidGroup);

  // 3. Chapter 1 Dawn Valley Landmarks: Border Watchtowers + Rising Smoke Plumes + Shrines + Ruins + Shadufs
  const dawnLandmarksGroup = new THREE.Group();
  root.add(dawnLandmarksGroup);

  const postCoords = [
    { x: -38, z: 8 },
    { x: 44, z: -62 },
  ];
  const postTopPositions: THREE.Vector3[] = [];
  const towerBaseGeo = new THREE.BoxGeometry(6, 13, 6);
  const towerCollarGeo = new THREE.BoxGeometry(6.45, 0.55, 6.45);
  const parapetGeo = new THREE.BoxGeometry(6.9, 1.15, 6.9);
  const merlonGeo = new THREE.BoxGeometry(1.15, 0.95, 1.15);
  const towerDoorGeo = new THREE.BoxGeometry(1.75, 2.9, 0.5);
  geometries.push(towerBaseGeo, towerCollarGeo, parapetGeo, merlonGeo, towerDoorGeo);
  for (const pc of postCoords) {
    const post = new THREE.Group();
    const gy = groundHeightAt(pc.x, pc.z);
    post.position.set(pc.x, gy - 0.5, pc.z);
    const base = new THREE.Mesh(towerBaseGeo, mats.limestone);
    base.position.y = 6.5;
    base.castShadow = true;
    const collar = new THREE.Mesh(towerCollarGeo, mats.limestoneDark);
    collar.position.y = 12.85;
    const cap = new THREE.Mesh(parapetGeo, mats.limestoneDark);
    cap.position.y = 13.65;
    for (const mx of [-2.75, 2.75]) {
      for (const mz of [-2.75, 2.75]) {
        const merlon = new THREE.Mesh(merlonGeo, mats.limestone);
        merlon.position.set(mx, 14.65, mz);
        post.add(merlon);
      }
    }
    const door = new THREE.Mesh(towerDoorGeo, mats.sycamoreDark);
    door.position.set(0, 1.9, 2.95);
    const brazier = createStoneBrazier(mats, brazierAssets);
    brazier.position.set(0, 14.2, 0);
    post.add(base, collar, cap, door, brazier);
    dawnLandmarksGroup.add(post);
    postTopPositions.push(new THREE.Vector3(pc.x, gy + 16.5, pc.z));
  }

  // Rising matte grey smoke plumes above Border Posts (zero fire/bloom)
  const smokeGeo = new THREE.IcosahedronGeometry(0.95, 1);
  geometries.push(smokeGeo);
  const smokeMat = new THREE.MeshStandardMaterial({
    color: 0x8a857b,
    roughness: 0.98,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  localMaterials.push(smokeMat);
  const SMOKE_PUFFS = 28;
  const smokeInst = new THREE.InstancedMesh(smokeGeo, smokeMat, SMOKE_PUFFS);
  {
    const half = SMOKE_PUFFS / 2;
    for (let i = 0; i < SMOKE_PUFFS; i++) {
      const origin = postTopPositions[i < half ? 0 : 1];
      const localIdx = i < half ? i : i - half;
      const phase = localIdx / half;
      _dummy.position.set(origin.x + phase * 3.8, origin.y + phase * 24, origin.z + phase * 5.2);
      _dummy.rotation.set(0, i * 0.9, 0);
      _dummy.scale.setScalar(Math.max(0.05, (0.7 + phase * 2.1) * Math.sin(phase * Math.PI)));
      _dummy.updateMatrix();
      smokeInst.setMatrixAt(i, _dummy.matrix);
    }
    smokeInst.instanceMatrix.needsUpdate = true;
    smokeInst.computeBoundingSphere();
    if (smokeInst.boundingSphere) {
      smokeInst.boundingSphere.radius += 12;
    }
  }
  dawnLandmarksGroup.add(smokeInst);

  // Weathered Mudbrick Roadside Shrines (THREE.LOD)
  const shrineCoords = [
    { x: 50, z: 54, rot: -0.95 },
    { x: -56, z: -36, rot: 0.85 },
    { x: 52, z: -124, rot: -1.1 },
  ];
  for (const sc of shrineCoords) {
    const shrine = createMudbrickShrineLOD(mats, geometries, localMaterials);
    shrine.position.set(sc.x, groundHeightAt(sc.x, sc.z) - 0.35, sc.z);
    shrine.rotation.y = sc.rot;
    lodNodes.push(shrine);
    dawnLandmarksGroup.add(shrine);
  }

  // Ruined Fluted Colonnades flanking the valley dunes (THREE.LOD)
  const ruinCoords = [
    { x: -52, z: 72, rot: 0.45 },
    { x: 56, z: -18, rot: -0.5 },
    { x: -48, z: -102, rot: 0.32 },
  ];
  for (const rc of ruinCoords) {
    const ruin = createRuinedColonnadeLOD(mats, geometries);
    ruin.position.set(rc.x, groundHeightAt(rc.x, rc.z) - 0.3, rc.z);
    ruin.rotation.y = rc.rot;
    lodNodes.push(ruin);
    dawnLandmarksGroup.add(ruin);
  }

  // Nile Riverbanks: Timber Shaduf & Stepped Limestone Nilometer Piers
  const shadufZCoords = [26, -72];
  const shadufArms: THREE.Object3D[] = [];
  for (const sz of shadufZCoords) {
    const sx = nileCenterX(sz) + 27;
    const quay = createNileShadufQuay(mats, geometries);
    quay.position.set(sx, -1.0, sz);
    dawnLandmarksGroup.add(quay);
    const arm = quay.getObjectByName('shadufArm');
    if (arm) shadufArms.push(arm);
  }

  // Scattered half-buried mudbrick ruins / ancient arched boundary stelae across dunes
  const stelaShape = new THREE.Shape();
  stelaShape.moveTo(-1.55, -2.6);
  stelaShape.lineTo(1.55, -2.6);
  stelaShape.lineTo(1.38, 1.45);
  stelaShape.absarc(0, 1.45, 1.38, 0, Math.PI, false);
  stelaShape.closePath();
  const stelaGeo = new THREE.ExtrudeGeometry(stelaShape, {
    depth: 1.25,
    bevelEnabled: true,
    bevelSize: 0.14,
    bevelThickness: 0.14,
    bevelSegments: 1,
    curveSegments: 10,
  });
  stelaGeo.translate(0, 0, -0.625);
  geometries.push(stelaGeo);
  const stelaInst = new THREE.InstancedMesh(stelaGeo, mats.mudbrick, 14);
  for (let i = 0; i < 14; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = 95 - i * 20;
    const x = nileCenterX(z) + side * (58 + (i % 4) * 14);
    const y = groundHeightAt(x, z);
    _dummy.position.set(x, y + 1.4, z);
    _dummy.rotation.set(((i % 3) - 1) * 0.08, i * 0.7, ((i % 5) - 2) * 0.05);
    const sc = 0.8 + (i % 3) * 0.28;
    _dummy.scale.set(sc, sc * (0.75 + (i % 2) * 0.4), sc);
    _dummy.updateMatrix();
    stelaInst.setMatrixAt(i, _dummy.matrix);
  }
  stelaInst.instanceMatrix.needsUpdate = true;
  stelaInst.computeBoundingSphere();
  dawnLandmarksGroup.add(stelaInst);

  // 4. Nile Felucca Boats (Chapters 1_3, 1_4, 1_6)
  const boatsGroup = new THREE.Group();
  root.add(boatsGroup);
  const boatConfigs = [
    { z: -25, offset: -9, rot: 0.15 },
    { z: -55, offset: 9, rot: -0.2 },
    { z: -90, offset: -10, rot: 0.1 },
    { z: 35, offset: 8, rot: -0.1 },
  ];
  const boats: THREE.Group[] = [];
  for (const cfg of boatConfigs) {
    const b = createFeluccaBoat(mats, geometries);
    b.position.set(nileCenterX(cfg.z) + cfg.offset, -0.5, cfg.z);
    b.rotation.y = cfg.rot;
    boatsGroup.add(b);
    boats.push(b);
  }

  // 5. Living Memphis Cityscape (Chapter 1_6)
  const memphisGroup = new THREE.Group();
  memphisGroup.visible = false;
  root.add(memphisGroup);

  const templeStepGeo = new THREE.BoxGeometry(50, 1.6, 62);
  const templeBaseGeo = new THREE.BoxGeometry(46, 4, 58);
  const colGeo = new THREE.CylinderGeometry(1.05, 1.35, 15.2, 10);
  const colCapGeo = new THREE.CylinderGeometry(1.78, 1.05, 1.6, 10);
  const architraveBeamGeo = new THREE.BoxGeometry(30, 1.8, 2.8);
  const quayGeo = new THREE.BoxGeometry(10, 3.2, 220);
  const quayCopingGeo = new THREE.BoxGeometry(1.1, 0.48, 220);
  const houseGeo = new THREE.BoxGeometry(9, 6.5, 9);
  const houseParapetGeo = new THREE.BoxGeometry(9.6, 0.85, 9.6);
  const houseBeamGeo = new THREE.BoxGeometry(9.8, 0.42, 1.2);
  geometries.push(
    templeStepGeo,
    templeBaseGeo,
    colGeo,
    colCapGeo,
    architraveBeamGeo,
    quayGeo,
    quayCopingGeo,
    houseGeo,
    houseParapetGeo,
    houseBeamGeo
  );

  const templeStep = new THREE.Mesh(templeStepGeo, mats.limestoneDark);
  templeStep.position.set(-48, 0.4, -20);
  const templeBase = new THREE.Mesh(templeBaseGeo, mats.limestone);
  templeBase.position.set(-48, 2, -20);
  memphisGroup.add(templeStep, templeBase);

  const colInst = new THREE.InstancedMesh(colGeo, mats.limestone, 16);
  const colCapInst = new THREE.InstancedMesh(colCapGeo, mats.limestoneDark, 16);
  const architraveInst = new THREE.InstancedMesh(architraveBeamGeo, mats.limestoneDark, 4);
  let cIdx = 0;
  for (let row = 0; row < 4; row++) {
    const rz = -40 + row * 12;
    _dummy.position.set(-48, 21.1, rz);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    architraveInst.setMatrixAt(row, _dummy.matrix);

    for (let col = 0; col < 4; col++) {
      const cx = -60 + col * 8;
      _dummy.position.set(cx, 11.6, rz);
      _dummy.updateMatrix();
      colInst.setMatrixAt(cIdx, _dummy.matrix);

      _dummy.position.set(cx, 19.6, rz);
      _dummy.updateMatrix();
      colCapInst.setMatrixAt(cIdx, _dummy.matrix);
      cIdx++;
    }
  }
  colInst.instanceMatrix.needsUpdate = true;
  colInst.computeBoundingSphere();
  colCapInst.instanceMatrix.needsUpdate = true;
  colCapInst.computeBoundingSphere();
  architraveInst.instanceMatrix.needsUpdate = true;
  architraveInst.computeBoundingSphere();
  memphisGroup.add(colInst, colCapInst, architraveInst);

  const quayLeft = new THREE.Mesh(quayGeo, mats.limestoneDark);
  quayLeft.position.set(-28, 0.8, -20);
  const quayLeftCoping = new THREE.Mesh(quayCopingGeo, mats.limestone);
  quayLeftCoping.position.set(-23.2, 2.55, -20);
  const quayRight = new THREE.Mesh(quayGeo, mats.limestoneDark);
  quayRight.position.set(28, 0.8, -20);
  const quayRightCoping = new THREE.Mesh(quayCopingGeo, mats.limestone);
  quayRightCoping.position.set(23.2, 2.55, -20);
  memphisGroup.add(quayLeft, quayLeftCoping, quayRight, quayRightCoping);

  const houseInst = new THREE.InstancedMesh(houseGeo, mats.mudbrick, 28);
  const houseParapetInst = new THREE.InstancedMesh(houseParapetGeo, mats.limestoneDark, 28);
  const houseBeamInst = new THREE.InstancedMesh(houseBeamGeo, mats.sycamoreDark, 28);
  for (let i = 0; i < 28; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const hx = side * (42 + (i % 4) * 14);
    const hz = 75 - Math.floor(i / 2) * 16;
    const ry = ((i % 4) - 1.5) * 0.05;
    const sx = 0.85 + (i % 3) * 0.25;
    const sy = 0.7 + (i % 4) * 0.35;
    const sz = 0.9 + (i % 2) * 0.25;

    _dummy.position.set(hx, 3.2, hz);
    _dummy.rotation.set(0, ry, 0);
    _dummy.scale.set(sx, sy, sz);
    _dummy.updateMatrix();
    houseInst.setMatrixAt(i, _dummy.matrix);

    const roofY = 3.2 + (6.5 * sy) * 0.5;
    _dummy.position.set(hx, roofY + 0.35, hz);
    _dummy.scale.set(sx, 1, sz);
    _dummy.updateMatrix();
    houseParapetInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(hx, roofY - 0.55, hz);
    _dummy.scale.set(sx, 1, sz);
    _dummy.updateMatrix();
    houseBeamInst.setMatrixAt(i, _dummy.matrix);
  }
  houseInst.instanceMatrix.needsUpdate = true;
  houseInst.computeBoundingSphere();
  houseParapetInst.instanceMatrix.needsUpdate = true;
  houseParapetInst.computeBoundingSphere();
  houseBeamInst.instanceMatrix.needsUpdate = true;
  houseBeamInst.computeBoundingSphere();
  memphisGroup.add(houseInst, houseParapetInst, houseBeamInst);

  const MEMPHIS_BRAZIER_COUNT = 5;
  const memphisBrazierStandInst = new THREE.InstancedMesh(brazierAssets.standGeo, mats.limestoneDark, MEMPHIS_BRAZIER_COUNT);
  const memphisBrazierBowlInst = new THREE.InstancedMesh(brazierAssets.bowlGeo, mats.bronze, MEMPHIS_BRAZIER_COUNT);
  const memphisBrazierRimInst = new THREE.InstancedMesh(brazierAssets.rimGeo, mats.bronze, MEMPHIS_BRAZIER_COUNT);
  const memphisBrazierAshInst = new THREE.InstancedMesh(brazierAssets.ashGeo, brazierAssets.ashMat, MEMPHIS_BRAZIER_COUNT);
  for (let i = 0; i < MEMPHIS_BRAZIER_COUNT; i++) {
    const bz = 60 - i * 40;
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.position.set(24, 2.4 + 1.1, bz);
    _dummy.updateMatrix();
    memphisBrazierStandInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(24, 2.4 + 2.4, bz);
    _dummy.updateMatrix();
    memphisBrazierBowlInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(24, 2.4 + 2.72, bz);
    _dummy.updateMatrix();
    memphisBrazierRimInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(24, 2.4 + 2.68, bz);
    _dummy.scale.set(1.24, 0.44, 1.24);
    _dummy.updateMatrix();
    memphisBrazierAshInst.setMatrixAt(i, _dummy.matrix);
  }
  memphisBrazierStandInst.instanceMatrix.needsUpdate = true;
  memphisBrazierStandInst.computeBoundingSphere();
  memphisBrazierBowlInst.instanceMatrix.needsUpdate = true;
  memphisBrazierBowlInst.computeBoundingSphere();
  memphisBrazierRimInst.instanceMatrix.needsUpdate = true;
  memphisBrazierRimInst.computeBoundingSphere();
  memphisBrazierAshInst.instanceMatrix.needsUpdate = true;
  memphisBrazierAshInst.computeBoundingSphere();
  memphisGroup.add(
    memphisBrazierStandInst,
    memphisBrazierBowlInst,
    memphisBrazierRimInst,
    memphisBrazierAshInst
  );

  let lastSmokeUpdate = -1;
  let lastBannerTime = -1;

  return {
    root,
    menuPylonGroup,
    courtyardGroup,
    memphisGroup,
    boatsGroup,
    setMode: (mode) => {
      courtyardGroup.visible = mode === 'menu' || mode === 'dawn';
      stepPyramidGroup.visible = mode === 'menu' || mode === 'dawn';
      dawnLandmarksGroup.visible = mode === 'dawn' || mode === 'menu';
      boatsGroup.visible = mode === 'dawn' || mode === 'memphis';
      memphisGroup.visible = mode === 'memphis';
      lastSmokeUpdate = -1;
      lastBannerTime = -1;
    },
    update: (time, camera) => {
      if (camera && (dawnLandmarksGroup.visible || stepPyramidGroup.visible)) {
        for (let i = 0; i < lodNodes.length; i++) {
          lodNodes[i].update(camera);
        }
      }

      // Kerosene lantern sway in plateau wind + subtle warm wick flicker + Verlet pylon banners
      if (courtyardGroup.visible) {
        lantern.pivotGroup.rotation.z = Math.sin(time * 1.45) * 0.11;
        lantern.pivotGroup.rotation.x = Math.cos(time * 1.05) * 0.05;
        lantern.wickMat.emissiveIntensity = 1.38 + Math.sin(time * 7.2) * 0.18;

        const bannerDt = lastBannerTime < 0 ? 1 / 60 : Math.min(0.033, Math.max(0.001, time - lastBannerTime));
        lastBannerTime = time;
        const breezeLat = Math.sin(time * 0.72) * 2.1 + Math.cos(time * 1.65) * 0.9;
        const breezeOut = 2.8 + Math.sin(time * 1.15) * 1.4;
        stepVerletRibbon(pylonBannerL, bannerDt, -6.1, 14.8, 3.25, breezeLat, 0, 11, time, {
          gravityY: -12.0,
          axialWindZ: breezeOut,
          damping: 0.91,
          flutterScale: 0.65,
          phaseOffset: 0.4,
        });
        stepVerletRibbon(pylonBannerR, bannerDt, 6.1, 14.8, 3.25, breezeLat, 0, 11, time, {
          gravityY: -12.0,
          axialWindZ: breezeOut,
          damping: 0.91,
          flutterScale: 0.65,
          phaseOffset: 2.1,
        });
        writeRibbonStrip(pylonBannerL, bannerPositions, 0.42, 0, 0.35);
        writeRibbonStrip(pylonBannerR, bannerPositions, 0.42, BANNER_STRIDE, 0.35);
        bannerPosAttr.needsUpdate = true;
      }

      if (boatsGroup.visible) {
        for (let idx = 0; idx < boats.length; idx++) {
          const b = boats[idx];
          b.position.y = -0.5 + Math.sin(time * 1.4 + idx) * 0.14;
          b.rotation.z = Math.sin(time * 1.1 + idx) * 0.03;
          b.rotation.x = Math.cos(time * 0.95 + idx * 1.4) * 0.018;
        }
      }

      if (dawnLandmarksGroup.visible) {
        for (let idx = 0; idx < shadufArms.length; idx++) {
          shadufArms[idx].rotation.z = -0.18 + Math.sin(time * 0.65 + idx * 1.7) * 0.16;
        }

        if (lastSmokeUpdate < 0 || time - lastSmokeUpdate >= 0.032) {
          lastSmokeUpdate = time;
          const half = SMOKE_PUFFS / 2;
          for (let i = 0; i < SMOKE_PUFFS; i++) {
            const origin = postTopPositions[i < half ? 0 : 1];
            const localIdx = i < half ? i : i - half;
            const phase = ((time * 0.22 + localIdx / half) % 1.0);
            const driftX = Math.sin(time * 0.6 + localIdx) * 1.8 + phase * 3.8;
            const driftZ = phase * 5.2; // blown subtly southward by north wind
            _dummy.position.set(
              origin.x + driftX,
              origin.y + phase * 24,
              origin.z + driftZ
            );
            _dummy.rotation.set(time * 0.4 + i, i * 0.9, 0);
            const puffScale = (0.7 + phase * 2.1) * Math.sin(phase * Math.PI);
            _dummy.scale.setScalar(Math.max(0.05, puffScale));
            _dummy.updateMatrix();
            smokeInst.setMatrixAt(i, _dummy.matrix);
          }
          smokeInst.instanceMatrix.needsUpdate = true;
        }
      }
    },
    dispose: () => {
      crateInst.dispose();
      crateBraceInst.dispose();
      shelfPlankInst.dispose();
      shelfDivInst.dispose();
      memphisBrazierStandInst.dispose();
      memphisBrazierBowlInst.dispose();
      memphisBrazierRimInst.dispose();
      memphisBrazierAshInst.dispose();
      smokeInst.dispose();
      stelaInst.dispose();
      colInst.dispose();
      colCapInst.dispose();
      architraveInst.dispose();
      houseInst.dispose();
      houseParapetInst.dispose();
      houseBeamInst.dispose();
      geometries.forEach((g) => g.dispose());
      localMaterials.forEach((m) => m.dispose());
      geometries.length = 0;
      localMaterials.length = 0;
      lodNodes.length = 0;
      boats.length = 0;
      shadufArms.length = 0;
      postTopPositions.length = 0;
    },
  };
}
