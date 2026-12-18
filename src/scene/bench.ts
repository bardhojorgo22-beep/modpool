// The assembly bench. A dark showcase room where an item is assembled from
// holographic parts. It is driven ONLY by campaign snapshots (real invoice states in
// live mode): a pledge turning Received launches an energy comet that lands and docks
// parts; the campaign reaching `settling` locks the item with a settlement burst;
// `refunding` ejects the parts and dims the room while refund comets fly back out.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { CampaignStatus, ItemType, PledgeStatus } from '@/lib/types';
import { buildItem, type ItemSpec, type PartSpec } from './items';
import { backdropMaterial, beamMaterial, COLORS, floorMaterial, holoMaterial, projectorMaterial, ringMaterial, shockMaterial, VignetteShader } from './materials';
import { Particles } from './particles';

export interface BenchView {
  id: string;
  item: ItemType;
  goal: number;
  status: CampaignStatus;
  pledges: { id: string; status: PledgeStatus; amount: number; backer: string; approved?: boolean }[];
}

export type BenchPhase = 'intro' | 'funding' | 'locking' | 'showcase' | 'ejecting' | 'dimmed';

type PartState = 'floating' | 'flying' | 'docked' | 'ejected';

interface PartRT {
  spec: PartSpec;
  index: number;
  obj: THREE.Group;
  solid: THREE.Mesh;
  solidMat: THREE.MeshStandardMaterial;
  edges: THREE.LineSegments;
  edgeMat: THREE.LineBasicMaterial;
  holo: THREE.Mesh;
  holoMat: THREE.ShaderMaterial;
  blueprint: THREE.LineSegments;
  state: PartState;
  t: number;
  dur: number;
  from: THREE.Vector3;
  fromQ: THREE.Quaternion;
  orbit: { a: number; r: number; h: number; speed: number; spin: THREE.Vector3; seed: number };
  flash: number;
  holoLevel: number;
  solidLevel: number;
  appear: number; // intro materialize 0..1
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
}

interface Comet {
  from: THREE.Vector3;
  ctrl: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  dur: number;
  delay: number;
  color: THREE.Color;
  refund: boolean;
  frac: number;
  label?: HTMLDivElement;
  labelPos: THREE.Vector3;
  labelAge: number;
  done?: boolean;
}

const ITEM_Y = 0.82;
const PEDESTAL_SCALE = 0.8;
const RING_R = 2.1;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);
const easeOutBack = (t: number) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const damp = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

export class Bench {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private vignette: ShaderPass;
  private reflector: Reflector;
  private last = performance.now();
  private raf = 0;
  private disposed = false;
  private ro: ResizeObserver;
  private time = 0;

  private root = new THREE.Group(); // item root at pedestal top
  private blueprintGroup = new THREE.Group();
  private parts: PartRT[] = [];
  private item!: ItemSpec;
  private accent = COLORS.cyan.clone();
  private center = new THREE.Vector3();
  private itemScale = 1;
  private offsetX = 0;

  private particles: Particles;
  private comets: Comet[] = [];
  private ring: THREE.Mesh<THREE.RingGeometry, THREE.ShaderMaterial>;
  private shock: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private floorMat: THREE.ShaderMaterial;
  private backdropMat: THREE.ShaderMaterial;
  private beamMat: THREE.ShaderMaterial;
  private projector!: THREE.ShaderMaterial;
  private rimTop!: THREE.MeshBasicMaterial;
  private dust: THREE.Points;
  private key: THREE.SpotLight;
  private rimA: THREE.PointLight;
  private rimB: THREE.PointLight;
  private core: THREE.PointLight;
  private hemi: THREE.HemisphereLight;

  // driven state
  private known = new Map<string, PledgeStatus>();
  private approvedSeen = new Set<string>();
  private campaignId = '';
  private initialized = false;
  private goal = 1;
  private status: CampaignStatus = 'funding';
  private arrived = 0; // progress fraction whose comets have landed
  private shownProgress = 0;
  private yaw = 0;
  private yawVel = 0.0;
  private explode = 1.1;
  private lockT = -1;
  private burstDone = false;
  private success = 0;
  private dim = 0;
  private pulse = 0;
  private flash = 0;
  private shake = 0;
  private introT = 0;
  private appearClock = 0;
  private phase: BenchPhase = 'intro';
  private pointer = new THREE.Vector2();
  private pointerS = new THREE.Vector2();
  private labelsEl: HTMLDivElement;

  onPhase?: (p: BenchPhase) => void;
  private frames = 0;

  /** Debug/screenshot helper: current scene state (exposed as window.__bench in the browser). */
  /** Debug: hide/show a scene layer by name (wall, beam, floor, mirror, dust, ring). */
  toggle(name: string) {
    const o = this.named.get(name);
    if (o) o.visible = !o.visible;
    return o?.visible;
  }
  private named = new Map<string, THREE.Object3D>();

  debug() {
    const count = (st: PartState) => this.parts.filter((p) => p.state === st).length;
    return { phase: this.phase, status: this.status, arrived: +this.arrived.toFixed(3), docked: count('docked'), flying: count('flying'), floating: count('floating'), ejected: count('ejected'), comets: this.comets.length, frames: this.frames, time: +this.time.toFixed(2) };
  }

  constructor(private host: HTMLElement) {
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(pr);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    host.appendChild(this.renderer.domElement);
    this.labelsEl = document.createElement('div');
    this.labelsEl.className = 'bench-labels';
    host.appendChild(this.labelsEl);

    this.scene.background = COLORS.bg.clone();
    this.scene.fog = new THREE.FogExp2(COLORS.bg.getHex(), 0.035);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.9;
    pmrem.dispose();

    // ---- lights
    this.hemi = new THREE.HemisphereLight('#6f8fb8', '#05070b', 0.35);
    this.key = new THREE.SpotLight('#e8f3ff', 150, 22, 0.38, 0.7, 1.6);
    this.key.position.set(3.4, 8.2, 4.6);
    this.key.target.position.set(0, ITEM_Y + 1.1, 0);
    this.rimA = new THREE.PointLight('#38cfff', 26, 14, 1.8);
    this.rimA.position.set(-3.6, 3.2, -2.8);
    this.rimB = new THREE.PointLight('#7d62ff', 22, 14, 1.8);
    this.rimB.position.set(3.8, 2.6, -3.2);
    this.core = new THREE.PointLight('#45dbff', 3, 6, 2);
    this.scene.add(this.hemi, this.key, this.key.target, this.rimA, this.rimB, this.core);

    // ---- room
    this.reflector = new Reflector(new THREE.CircleGeometry(30, 64), { textureWidth: 1024, textureHeight: 1024, color: 0x9aa6b8, clipBias: 0.003 });
    this.reflector.rotation.x = -Math.PI / 2;
    this.scene.add(this.reflector);
    this.named.set('mirror', this.reflector);
    this.floorMat = floorMaterial();
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.004;
    floor.renderOrder = 1;
    this.scene.add(floor);
    this.named.set('floor', floor);

    this.backdropMat = backdropMaterial();
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 14, 96, 1, true), this.backdropMat);
    wall.position.y = 6.5;
    this.scene.add(wall);
    this.named.set('wall', wall);

    this.beamMat = beamMaterial();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 1.45, 7.4, 64, 1, true), this.beamMat);
    beam.position.y = 3.75;
    this.scene.add(beam);
    this.named.set('beam', beam);

    this.buildPedestal();

    this.ring = new THREE.Mesh(new THREE.RingGeometry(1.95, 2.24, 256, 1), ringMaterial());
    this.ring.material.uniforms.uInner.value = 1.95;
    this.ring.material.uniforms.uOuter.value = 2.24;
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.012;
    this.ring.renderOrder = 2;
    this.scene.add(this.ring);

    this.shock = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), shockMaterial());
    this.shock.rotation.x = -Math.PI / 2;
    this.shock.position.y = 0.02;
    this.shock.renderOrder = 3;
    this.scene.add(this.shock);

    this.particles = new Particles(5000, pr);
    this.scene.add(this.particles.points);
    this.dust = this.makeDust();
    this.scene.add(this.dust);
    this.named.set('dust', this.dust);
    this.named.set('ring', this.ring);

    this.root.position.y = ITEM_Y;
    this.scene.add(this.root, this.blueprintGroup);
    this.blueprintGroup.position.y = ITEM_Y;

    // ---- post
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.85, 0.55, 0.32);
    this.composer.addPass(this.bloom);
    this.vignette = new ShaderPass(VignetteShader);
    this.composer.addPass(this.vignette);
    this.composer.addPass(new OutputPass());

    this.camera.position.set(0, 4.6, 11.5);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    host.addEventListener('pointermove', this.onPointer);
    this.setItem('sword');
    this.loop();
  }

  private onPointer = (e: PointerEvent) => {
    const r = this.host.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
  };

  private buildPedestal() {
    const metal = new THREE.MeshStandardMaterial({ color: '#0b1018', metalness: 0.85, roughness: 0.34 });
    const metal2 = new THREE.MeshStandardMaterial({ color: '#141c28', metalness: 0.9, roughness: 0.25 });
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 1.42, 0.3, 96), metal);
    base.position.y = 0.15;
    const mid = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 1.12, 0.5, 96), metal2);
    mid.position.y = 0.55;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.04, 0.98, 0.09, 96), metal);
    top.position.y = 0.845;
    this.rimTop = new THREE.MeshBasicMaterial({ color: COLORS.cyan.clone().multiplyScalar(3) });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.04, 0.011, 8, 192), this.rimTop);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.89;
    const rim2 = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.008, 8, 192), this.rimTop);
    rim2.rotation.x = Math.PI / 2;
    rim2.position.y = 0.01;
    const midLine = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.006, 6, 192), new THREE.MeshBasicMaterial({ color: COLORS.cyan.clone().multiplyScalar(1.2) }));
    midLine.rotation.x = Math.PI / 2;
    midLine.position.y = 0.42;
    this.projector = projectorMaterial();
    const disk = new THREE.Mesh(new THREE.CircleGeometry(0.98, 96), this.projector);
    disk.rotation.x = -Math.PI / 2;
    disk.position.y = 0.893;
    g.add(base, mid, top, rim, rim2, midLine, disk);
    g.scale.set(PEDESTAL_SCALE, PEDESTAL_SCALE * 0.92, PEDESTAL_SCALE);
    this.scene.add(g);
  }

  private makeDust() {
    const n = 420;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt(Math.random()) * 2.4, a = Math.random() * Math.PI * 2;
      pos.set([Math.cos(a) * r, 0.3 + Math.random() * 6.5, Math.sin(a) * r], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ color: '#9fdcff', size: 0.018, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    return new THREE.Points(g, m);
  }

  // ------------------------------------------------------------------ item

  setItem(type: ItemType) {
    if (this.item?.type === type) return;
    for (const p of this.parts) {
      this.root.remove(p.obj);
      this.blueprintGroup.remove(p.blueprint);
      p.solid.geometry.dispose(); p.edges.geometry.dispose(); p.blueprint.geometry.dispose();
      p.solidMat.dispose(); p.edgeMat.dispose(); p.holoMat.dispose();
    }
    this.item = buildItem(type);
    this.accent = new THREE.Color(this.item.accent);
    this.center.set(0, this.item.height / 2, 0);
    this.itemScale = 2.75 / this.item.height;
    this.root.scale.setScalar(this.itemScale);
    this.blueprintGroup.scale.setScalar(this.itemScale);
    const n = this.item.parts.length;
    this.parts = this.item.parts.map((spec, index) => {
      const solidMat = new THREE.MeshStandardMaterial({
        color: '#2b3546', metalness: 0.82, roughness: 0.26, envMapIntensity: 1.6,
        emissive: spec.accent ? this.accent : new THREE.Color(0), emissiveIntensity: spec.accent ? 2.4 : 0,
        transparent: true, opacity: 1,
      });
      const solid = new THREE.Mesh(spec.geo, solidMat);
      const eg = new THREE.EdgesGeometry(spec.geo, 28);
      const edgeMat = new THREE.LineBasicMaterial({ color: this.accent.clone().multiplyScalar(1.6), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
      const edges = new THREE.LineSegments(eg, edgeMat);
      const holoMat = holoMaterial(this.accent);
      const holo = new THREE.Mesh(spec.geo, holoMat);
      holo.renderOrder = 5;
      const obj = new THREE.Group();
      obj.add(solid, edges, holo);
      this.root.add(obj);
      const bp = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: this.accent, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false }));
      bp.position.copy(spec.pos);
      bp.quaternion.setFromEuler(spec.rot);
      this.blueprintGroup.add(bp);
      const a = (index / n) * Math.PI * 2 + 0.4;
      const p: PartRT = {
        spec, index, obj, solid, solidMat, edges, edgeMat, holo, holoMat, blueprint: bp,
        state: 'floating', t: 0, dur: 0.95, from: new THREE.Vector3(), fromQ: new THREE.Quaternion(),
        orbit: { a, r: (1.25 + (index % 3) * 0.16) / this.itemScale * 1.25, h: 0.15 + ((index * 0.618) % 1) * (this.item.height * 0.95), speed: 0.11 + (index % 4) * 0.012, spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.9), seed: Math.random() * 10 },
        flash: 0, holoLevel: 1, solidLevel: 0, appear: 0, vel: new THREE.Vector3(), angVel: new THREE.Vector3(),
      };
      return p;
    });
    this.applyMaterialAccent();
    this.initialized = false;
    this.known.clear();
  }

  /** New campaign on the bench: start from a clean build state. */
  private resetDriven() {
    this.initialized = false;
    this.known.clear();
    this.approvedSeen.clear();
    this.arrived = 0;
    this.lockT = -1;
    this.burstDone = false;
    this.explode = 1.1;
    for (const c of this.comets) c.label?.remove();
    this.comets = [];
    for (const p of this.parts) {
      p.state = 'floating';
      p.holoLevel = 1;
      p.solidLevel = 0;
      p.appear = 0;
      p.obj.rotation.set(0, 0, 0);
      p.obj.position.set(Math.cos(p.orbit.a) * p.orbit.r, p.orbit.h, Math.sin(p.orbit.a) * p.orbit.r);
    }
    if (this.phase !== 'intro') this.introT = Math.max(this.introT, 0.5);
    this.appearClock = this.time;
  }

  private applyMaterialAccent() {
    (this.ring.material.uniforms.uColor.value as THREE.Color).copy(this.accent);
    (this.projector.uniforms.uColor.value as THREE.Color).copy(this.accent);
    (this.floorMat.uniforms.uColor.value as THREE.Color).copy(this.accent);
    (this.backdropMat.uniforms.uColor.value as THREE.Color).copy(this.accent);
    this.rimTop.color.copy(this.accent).multiplyScalar(3);
    this.core.color.copy(this.accent);
  }

  // ------------------------------------------------------------------ state sync

  sync(v: BenchView) {
    if (!this.item || v.item !== this.item.type) this.setItem(v.item);
    if (v.id !== this.campaignId) { this.campaignId = v.id; this.resetDriven(); }
    this.goal = Math.max(1, v.goal);
    const prevStatus = this.status;
    this.status = v.status;

    if (!this.initialized) {
      // First snapshot: show the current state without replaying history.
      this.initialized = true;
      for (const p of v.pledges) { this.known.set(p.id, p.status); if (p.approved) this.approvedSeen.add(p.id); }
      const held = v.pledges.filter((p) => p.status === 'received' || p.status === 'paid').reduce((s, p) => s + p.amount, 0);
      this.arrived = held / this.goal;
      const target = this.dockTarget();
      for (const p of this.parts) if (p.index < target) { p.state = 'docked'; p.holoLevel = 0; p.solidLevel = 1; }
      if (v.status === 'settled' || v.status === 'settling') { for (const p of this.parts) { p.state = 'docked'; p.holoLevel = 0; p.solidLevel = 1; } this.lockT = 1; this.burstDone = true; this.explode = 1; this.success = 1; this.phase = 'showcase'; }
      if (v.status === 'refunded' || v.status === 'refunding') { this.ejectAll(true); this.dim = 1; this.arrived = 0; this.phase = 'dimmed'; }
      return;
    }

    let stagger = 0;
    for (const p of v.pledges) {
      if (p.approved && !this.approvedSeen.has(p.id)) {
        this.approvedSeen.add(p.id);
        this.launchApproval(p.backer, stagger);
        stagger += 0.12;
      }
      const before = this.known.get(p.id);
      this.known.set(p.id, p.status);
      if (before === p.status) continue;
      const wasHeld = before === 'received' || before === 'paid';
      const isHeld = p.status === 'received' || p.status === 'paid';
      if (!wasHeld && isHeld) { this.launchComet(p.amount / this.goal, p.backer, p.amount, false, stagger); stagger += 0.14; }
      if (wasHeld && p.status === 'cancelled') { this.launchComet(p.amount / this.goal, p.backer, p.amount, true, stagger); stagger += 0.1; }
    }
    if ((v.status === 'refunding' || v.status === 'refunded') && prevStatus !== 'refunding' && prevStatus !== 'refunded') {
      this.ejectAll(false);
      this.setPhase('ejecting');
    }
  }

  private dockTarget() {
    const n = this.parts.length;
    if (this.status === 'settling' || this.status === 'settled' || this.status === 'approving') return n;
    return Math.min(n - 1, Math.floor(clamp01(this.arrived) * n + 1e-6));
  }

  private launchComet(frac: number, backer: string, amount: number, refund: boolean, delay: number) {
    const a = Math.random() * Math.PI * 2;
    const ringPt = new THREE.Vector3(Math.sin(a) * RING_R, 0.05, Math.cos(a) * RING_R);
    const target = new THREE.Vector3(0, ITEM_Y + this.item.height * 0.55 * this.itemScale, 0);
    const from = refund ? target.clone() : ringPt;
    const to = refund ? ringPt.clone().multiplyScalar(1.9).setY(0.3) : target;
    const ctrl = from.clone().lerp(to, 0.5).add(new THREE.Vector3(0, 1.6, 0)).add(ringPt.clone().multiplyScalar(0.35));
    const c: Comet = { from, ctrl, to, t: 0, dur: refund ? 1.1 : 0.85, delay, color: refund ? COLORS.refund.clone() : this.accent.clone(), refund, frac, labelPos: ringPt.clone().multiplyScalar(1.12).setY(refund ? 0.9 : 0.55), labelAge: 0 };
    const live = this.comets.filter((x) => x.label);
    if (live.length >= 3) { live[0].label?.remove(); live[0].label = undefined; }
    c.labelPos = this.labelSlot();
    const ckb = amount / 1e8;
    const el = document.createElement('div');
    el.className = `bench-label ${refund ? 'is-refund' : ''}`;
    el.innerHTML = refund
      ? `<b>&minus;${ckb.toLocaleString(undefined, { maximumFractionDigits: 2 })} CKB</b><span>refunded &rarr; ${escapeHtml(backer)}</span>`
      : `<b>+${ckb.toLocaleString(undefined, { maximumFractionDigits: 2 })} CKB</b><span>${escapeHtml(backer)} &middot; held</span>`;
    el.style.opacity = '0';
    this.labelsEl.appendChild(el);
    c.label = el;
    if (refund) this.arrived = Math.max(0, this.arrived - frac);
    this.comets.push(c);
  }

  /** Approval mode: a backer's approval flies in as a small gold spark (no money moves). */
  private launchApproval(backer: string, delay: number) {
    const a = Math.random() * Math.PI * 2;
    const from = new THREE.Vector3(Math.sin(a) * RING_R, 0.05, Math.cos(a) * RING_R);
    const to = new THREE.Vector3(0, ITEM_Y + this.item.height * 0.5 * this.itemScale, 0);
    const ctrl = from.clone().lerp(to, 0.5).add(new THREE.Vector3(0, 1.2, 0));
    const el = document.createElement('div');
    el.className = 'bench-label is-approve';
    el.innerHTML = `<b>&#10003; approved</b><span>${escapeHtml(backer)}</span>`;
    el.style.opacity = '0';
    this.labelsEl.appendChild(el);
    const live = this.comets.filter((x) => x.label);
    if (live.length >= 3) { live[0].label?.remove(); live[0].label = undefined; }
    this.comets.push({ from, ctrl, to, t: 0, dur: 0.8, delay, color: COLORS.gold.clone(), refund: false, frac: 0, label: el, labelPos: this.labelSlot(), labelAge: 0 });
  }

  /** Labels stack to the camera's right of the item, clear of the left-hand HUD, cycling through 3 slots. */
  private labelCursor = 0;
  private labelSlot() {
    this.camera.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0).setY(0).normalize();
    const slot = this.labelCursor++ % 3;
    return right.multiplyScalar(RING_R * 1.05 + slot * 0.12).setY(ITEM_Y + 0.35 + slot * 0.62);
  }

  private ejectAll(instant: boolean) {
    for (const p of this.parts) {
      const dir = p.obj.position.clone().sub(this.center).setY(0);
      if (dir.lengthSq() < 0.01) dir.set(Math.cos(p.orbit.a), 0, Math.sin(p.orbit.a));
      dir.normalize();
      p.vel.copy(dir.multiplyScalar(2.2 + Math.random() * 1.4)).add(new THREE.Vector3(0, 0.6 + Math.random() * 1.2, 0));
      p.angVel.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(5);
      p.state = 'ejected';
      p.t = 0;
      if (instant) {
        const out = new THREE.Vector3(Math.cos(p.orbit.a) * 3.4, 0.6 + p.orbit.h * 0.8, Math.sin(p.orbit.a) * 3.4);
        p.obj.position.copy(out);
        p.vel.set(0, 0, 0);
        p.solidLevel = 0;
        p.holoLevel = 0.3;
      } else if (p.solidLevel > 0.5) {
        this.particles.burst(this.root.localToWorld(p.obj.position.clone()), 10, COLORS.refund, 1.4, 0.06, 0.9);
      }
    }
  }

  private setPhase(p: BenchPhase) {
    if (this.phase === p) return;
    this.phase = p;
    this.onPhase?.(p);
  }

  // ------------------------------------------------------------------ frame

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const nowMs = performance.now();
    // Real browsers: clamp to 50 ms. Headless capture sets window.__benchMaxDt to keep real-time positions at low fps.
    const maxDt = (window as unknown as { __benchMaxDt?: number }).__benchMaxDt ?? 0.05;
    const dt = Math.min((nowMs - this.last) / 1000, maxDt);
    this.last = nowMs;
    this.time += dt;
    this.frames++;
    this.update(dt);
    this.composer.render(dt);
  };

  private slotTransform(p: PartRT, outPos: THREE.Vector3, outQ: THREE.Quaternion) {
    const yawQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    outPos.copy(p.spec.pos).sub(this.center).multiplyScalar(this.explode).add(this.center).applyQuaternion(yawQ);
    outQ.copy(yawQ).multiply(new THREE.Quaternion().setFromEuler(p.spec.rot));
  }

  private floatTransform(p: PartRT, outPos: THREE.Vector3) {
    const o = p.orbit;
    const a = o.a + this.time * o.speed;
    outPos.set(Math.cos(a) * o.r, o.h + Math.sin(this.time * 0.9 + o.seed) * 0.09, Math.sin(a) * o.r);
  }

  private update(dt: number) {
    const t = this.time;
    this.introT += dt;
    const intro = clamp01(this.introT / 2.6);
    if (this.phase === 'intro' && intro >= 1) this.setPhase(this.status === 'settled' || this.status === 'settling' ? 'showcase' : this.status.startsWith('refund') ? 'dimmed' : 'funding');

    // comets
    for (let i = this.comets.length - 1; i >= 0; i--) {
      const c = this.comets[i];
      if (c.delay > 0) { c.delay -= dt; continue; }
      c.labelAge += dt;
      if (c.label) this.placeLabel(c.label, c.labelPos, c.labelAge);
      if (!c.done) {
        c.t = Math.min(1, c.t + dt / c.dur);
        const pos = quadBezier(c.from, c.ctrl, c.to, easeInOut(c.t));
        for (let s = 0; s < 4; s++) {
          this.particles.emit({ pos, vel: new THREE.Vector3((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3), color: c.color, life: 0.55, size: 0.07, drag: 2.5 });
        }
        this.particles.emit({ pos, color: new THREE.Color(1, 1, 1).lerp(c.color, 0.4), life: 0.06, size: 0.32 });
        if (c.t >= 1) {
          c.done = true;
          if (!c.refund) {
            this.arrived += c.frac;
            this.pulse = 1;
            this.flash = Math.min(0.9, this.flash + 0.35);
            this.particles.burst(c.to, 36, c.color, 1.6, 0.07, 0.9);
          } else {
            this.particles.burst(c.to, 18, c.color, 1.0, 0.06, 0.8);
          }
        }
      }
      if (c.done && c.labelAge > 1.6) { c.label?.remove(); this.comets.splice(i, 1); }
    }
    const flying = this.comets.some((c) => !c.done);

    // docking according to landed progress
    const target = this.dockTarget();
    if (this.status === 'funding' || ((this.status === 'settling' || this.status === 'settled' || this.status === 'approving') && !flying)) {
      let launched = 0;
      for (const p of this.parts) {
        if (p.index < target && p.state === 'floating') {
          p.state = 'flying';
          p.t = -launched * 0.09;
          p.dur = this.status === 'funding' ? 0.95 : 0.7;
          p.from.copy(p.obj.position);
          p.fromQ.copy(p.obj.quaternion);
          launched++;
        }
      }
    }

    // lock sequence when goal reached and everything docked
    const allDocked = this.parts.every((p) => p.state === 'docked');
    if ((this.status === 'settling' || this.status === 'settled') && allDocked && this.lockT < 0) { this.lockT = 0; this.setPhase('locking'); }
    if (this.lockT >= 0 && this.lockT < 1) {
      this.lockT = Math.min(1, this.lockT + dt / 1.5);
      const k = this.lockT;
      this.explode = k < 0.45 ? 1.1 + 0.1 * Math.sin((k / 0.45) * Math.PI) : 1.0 + 0.1 * (1 - easeOutBack(clamp01((k - 0.45) / 0.55))) * 0.4;
      if (k > 0.45 && !this.burstDone) this.settleBurst();
      if (k >= 1) { this.explode = 1; this.setPhase('showcase'); }
    } else if (this.lockT < 0 && this.status === 'funding') {
      this.explode = damp(this.explode, 1.1, 3, dt);
    }

    // success / dim mixes
    const succ = this.burstDone ? 1 : 0;
    this.success = damp(this.success, succ, 1.6, dt);
    const failing = this.status === 'refunding' || this.status === 'refunded';
    this.dim = damp(this.dim, failing ? 1 : 0, 1.1, dt);
    if (failing && this.phase === 'ejecting' && this.dim > 0.9) this.setPhase('dimmed');

    // yaw: gentle sway while building, slow spin in showcase
    if (this.phase === 'showcase' || (this.lockT >= 0 && this.lockT >= 0.45)) {
      this.yawVel = damp(this.yawVel, 0.62, 1.2, dt);
      this.yaw += this.yawVel * dt;
    } else if (!failing) {
      const want = Math.sin(t * 0.32) * 0.42;
      this.yaw = damp(this.yaw, want, 2, dt);
    }

    // parts
    const tmpP = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
    const accentNow = this.accent.clone().lerp(COLORS.gold, this.success * 0.85).lerp(COLORS.refund, this.dim * 0.8);
    for (const p of this.parts) {
      p.flash = Math.max(0, p.flash - dt * 2.2);
      if (p.appear < 1) p.appear = clamp01((this.time - this.appearClock - 0.1 - p.index * 0.05) / 0.45);
      if (p.state === 'floating') {
        this.floatTransform(p, tmpP);
        p.obj.position.lerp(tmpP, 1 - Math.exp(-4 * dt));
        p.obj.rotation.x += p.orbit.spin.x * dt; p.obj.rotation.y += p.orbit.spin.y * dt; p.obj.rotation.z += p.orbit.spin.z * dt;
        p.holoLevel = damp(p.holoLevel, 1, 4, dt);
        p.solidLevel = damp(p.solidLevel, 0, 6, dt);
      } else if (p.state === 'flying') {
        p.t += dt / p.dur;
        const k = easeInOut(clamp01(p.t));
        this.slotTransform(p, tmpP, tmpQ);
        const ctrl = p.from.clone().lerp(tmpP, 0.5).add(new THREE.Vector3(0, 0.55, 0)).add(p.from.clone().setY(0).multiplyScalar(0.25));
        p.obj.position.copy(quadBezier(p.from, ctrl, tmpP, k));
        p.obj.quaternion.copy(p.fromQ).slerp(tmpQ, k);
        if (p.t > 0) {
          const wp = this.root.localToWorld(p.obj.position.clone());
          this.particles.emit({ pos: wp, vel: new THREE.Vector3((Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.2), color: this.accent, life: 0.7, size: 0.055, drag: 2 });
          this.particles.emit({ pos: wp, color: this.accent, life: 0.45, size: 0.1, drag: 3 });
        }
        if (p.t >= 1) {
          p.state = 'docked';
          p.flash = 1.4;
          this.pulse = Math.max(this.pulse, 0.7);
          this.particles.burst(this.root.localToWorld(p.obj.position.clone()), 22, new THREE.Color(1, 1, 1).lerp(this.success > 0.01 ? COLORS.gold : this.accent, 0.5), 1.1, 0.05, 0.7);
        }
      } else if (p.state === 'docked') {
        this.slotTransform(p, tmpP, tmpQ);
        p.obj.position.copy(tmpP);
        p.obj.quaternion.copy(tmpQ);
        p.holoLevel = damp(p.holoLevel, 0.14 - this.success * 0.1, 7, dt);
        p.solidLevel = damp(p.solidLevel, 1, 9, dt);
      } else if (p.state === 'ejected') {
        p.t += dt;
        p.vel.multiplyScalar(Math.exp(-1.6 * dt));
        p.vel.y -= 0.25 * dt;
        p.obj.position.addScaledVector(p.vel, dt);
        if (p.obj.position.y < 0.15) { p.obj.position.y = 0.15; p.vel.y = Math.abs(p.vel.y) * 0.3; }
        p.obj.rotation.x += p.angVel.x * dt; p.obj.rotation.y += p.angVel.y * dt; p.obj.rotation.z += p.angVel.z * dt;
        p.angVel.multiplyScalar(Math.exp(-0.8 * dt));
        p.solidLevel = damp(p.solidLevel, 0, 2.2, dt);
        p.holoLevel = damp(p.holoLevel, 0.28, 1.5, dt);
      }
      // materials
      const ap = easeOutQuart(p.appear);
      p.obj.scale.setScalar(0.6 + 0.4 * ap);
      const fl = p.flash + this.flash * 0.25;
      p.solid.visible = p.solidLevel > 0.01;
      p.solidMat.opacity = p.solidLevel * ap;
      p.solidMat.depthWrite = p.solidLevel > 0.9;
      p.solidMat.emissive.copy(p.spec.accent ? accentNow : new THREE.Color(1, 1, 1).lerp(accentNow, 0.5));
      p.solidMat.emissiveIntensity = (p.spec.accent ? 2.2 - this.success * 0.8 : 0) * (1 - this.dim * 0.7) + fl * 1.2;
      p.edgeMat.color.copy(accentNow).multiplyScalar(1.7 + fl * 2.5 - this.success * 0.5);
      p.edgeMat.opacity = (0.35 + 0.6 * Math.max(p.solidLevel, p.holoLevel)) * ap * (1 - this.dim * 0.5);
      p.holo.visible = p.holoLevel > 0.01;
      p.holoMat.uniforms.uOpacity.value = p.holoLevel * ap * (p.state === 'ejected' ? 0.8 + 0.2 * Math.sin(t * 17 + p.orbit.seed) : 1);
      p.holoMat.uniforms.uTime.value = t;
      (p.holoMat.uniforms.uColor.value as THREE.Color).copy(p.state === 'ejected' ? COLORS.refund : accentNow);
      p.blueprint.visible = p.state !== 'docked' && !failing;
      (p.blueprint.material as THREE.LineBasicMaterial).opacity = (0.05 + 0.05 * Math.sin(t * 2 + p.index)) * ap;
    }
    this.blueprintGroup.rotation.y = this.yaw;
    this.blueprintGroup.position.y = this.root.position.y;
    const bob = this.phase === 'showcase' ? Math.sin(t * 1.1) * 0.06 + 0.12 * this.success : 0;
    this.root.position.y = damp(this.root.position.y, ITEM_Y + bob, 3, dt);

    // ring
    const goalProgress = this.status === 'settling' || this.status === 'settled' ? Math.max(1, this.arrived) : this.arrived;
    this.shownProgress = damp(this.shownProgress, clamp01(goalProgress), 4.5, dt);
    const ru = this.ring.material.uniforms;
    ru.uProgress.value = this.shownProgress;
    ru.uDraw.value = easeOutQuart(clamp01((this.introT - 0.25) / 1.4));
    ru.uTime.value = t;
    this.pulse = Math.max(0, this.pulse - dt * 1.4);
    ru.uPulse.value = this.pulse + (this.phase === 'showcase' ? 0.25 + 0.15 * Math.sin(t * 2) : 0);
    if (this.status === 'approving') {
      const breathe = 0.5 + 0.5 * Math.sin(t * 2.4);
      (ru.uColor.value as THREE.Color).copy(accentNow).lerp(new THREE.Color('#e8f6ff'), 0.55 + 0.25 * breathe);
      ru.uPulse.value = Math.max(ru.uPulse.value, 0.25 + 0.3 * breathe);
    } else (ru.uColor.value as THREE.Color).copy(accentNow);

    // shockwave
    const su = this.shock.material.uniforms;
    if (su.uA.value > 0) {
      su.uR.value += dt * (4.5 + su.uR.value * 0.5);
      su.uA.value = Math.max(0, su.uA.value - dt * 0.55);
    }

    // lights, room
    const power = this.introT < 0.7 ? (Math.sin(this.introT * 60) > -0.2 ? 1 : 0.25) * clamp01(this.introT / 0.5) : 1;
    const dimK = 1 - this.dim * 0.62;
    this.flash = Math.max(0, this.flash - dt * 1.8);
    this.key.intensity = 150 * power * dimK * (1 + this.success * 0.15);
    this.key.color.set('#e8f3ff').lerp(new THREE.Color('#fff0d6'), this.success * 0.7);
    this.rimA.intensity = 26 * power * dimK;
    this.rimB.intensity = 22 * power * dimK;
    this.rimA.color.copy(this.accent).lerp(COLORS.refund, this.dim * 0.6);
    this.core.position.set(0, this.root.position.y + this.item.height * 0.55 * this.itemScale, 0);
    this.core.intensity = (3 + Math.min(this.flash, 1) * 12 + this.success * 2) * dimK * power;
    this.core.color.copy(accentNow);
    this.hemi.intensity = 0.35 * dimK;
    this.renderer.toneMappingExposure = (1.05 - this.dim * 0.38) * (0.35 + 0.65 * power);
    this.bloom.strength = 0.85 + Math.min(this.flash, 1) * 0.45 - this.success * 0.1 - this.dim * 0.25;
    this.bloom.threshold = 0.32 + this.success * 0.12;
    this.floorMat.uniforms.uTime.value = t;
    this.floorMat.uniforms.uDim.value = this.dim;
    (this.floorMat.uniforms.uColor.value as THREE.Color).copy(accentNow);
    this.backdropMat.uniforms.uTime.value = t;
    this.backdropMat.uniforms.uDim.value = this.dim;
    this.beamMat.uniforms.uTime.value = t;
    this.beamMat.uniforms.uIntensity.value = (0.1 + this.success * 0.08 + Math.min(this.flash, 1) * 0.03) * dimK * power;
    (this.beamMat.uniforms.uColor.value as THREE.Color).set('#9fdcff').lerp(COLORS.gold, this.success * 0.6);
    this.projector.uniforms.uTime.value = t;
    this.projector.uniforms.uLevel.value = (0.45 + this.pulse * 1.0) * dimK * power;
    (this.projector.uniforms.uColor.value as THREE.Color).copy(accentNow);
    this.rimTop.color.copy(accentNow).multiplyScalar((1.3 + this.pulse * 2.5) * dimK * power);
    this.dust.rotation.y += dt * 0.03;
    (this.dust.material as THREE.PointsMaterial).opacity = 0.5 * dimK;
    this.vignette.uniforms.uTime.value = t;
    this.vignette.uniforms.uStrength.value = 0.6 + this.dim * 0.2;
    this.particles.update(dt);

    // camera: intro dolly, slow orbit drift, pointer parallax, settle push-in, shake
    this.pointerS.lerp(this.pointer, 1 - Math.exp(-2.5 * dt));
    const ci = easeOutQuart(intro);
    const dist = THREE.MathUtils.lerp(12.5, 7.1 - this.success * 0.5 + this.dim * 0.6, ci);
    const ang = Math.sin(t * 0.11) * 0.2 + this.pointerS.x * 0.1 + (1 - ci) * 0.5;
    const h = THREE.MathUtils.lerp(5.6, 3.2 + this.success * 0.1, ci) - this.pointerS.y * 0.22;
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const sx = (Math.random() - 0.5) * this.shake * 0.08, sy = (Math.random() - 0.5) * this.shake * 0.08;
    this.camera.position.set(Math.sin(ang) * dist + sx, h + sy, Math.cos(ang) * dist);
    this.camera.lookAt(0, ITEM_Y + 1.12 + this.success * 0.15, 0);
  }

  /** Shift the subject sideways in frame (e.g. the hero, where text sits on the left). */
  setFraming(offsetX: number) {
    this.offsetX = offsetX;
    this.resize();
  }

  private settleBurst() {
    this.burstDone = true;
    const c = new THREE.Vector3(0, this.root.position.y + this.item.height * 0.5 * this.itemScale, 0);
    this.particles.burst(c, 420, COLORS.gold, 4.2, 0.08, 1.8);
    this.particles.burst(c, 220, new THREE.Color(1, 1, 1), 2.4, 0.05, 1.2);
    this.particles.burst(c, 160, this.accent.clone().lerp(COLORS.gold, 0.55), 3.2, 0.06, 1.5);
    const su = this.shock.material.uniforms;
    su.uR.value = 0.6;
    su.uA.value = 1.2;
    this.flash = 1.6;
    this.pulse = 1;
    this.shake = 1;
    for (const p of this.parts) p.flash = 1.6;
  }

  private placeLabel(el: HTMLDivElement, world: THREE.Vector3, age: number) {
    const v = world.clone().add(new THREE.Vector3(0, age * 0.35, 0)).project(this.camera);
    const r = this.host.getBoundingClientRect();
    const x = (v.x * 0.5 + 0.5) * r.width, y = (-v.y * 0.5 + 0.5) * r.height;
    const o = age < 0.2 ? age / 0.2 : age > 1.1 ? Math.max(0, 1 - (age - 1.1) / 0.45) : 1;
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    el.style.opacity = o.toFixed(3);
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1 ? 46 : 34;
    if (this.offsetX) this.camera.setViewOffset(w, h, -w * this.offsetX, 0, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    this.reflector.getRenderTarget().setSize(Math.round(w * pr * 0.5), Math.round(h * pr * 0.5));
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.host.removeEventListener('pointermove', this.onPointer);
    this.renderer.dispose();
    this.composer.dispose();
    this.renderer.domElement.remove();
    this.labelsEl.remove();
  }
}

function quadBezier(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, t: number) {
  const u = 1 - t;
  return new THREE.Vector3(
    u * u * a.x + 2 * u * t * b.x + t * t * c.x,
    u * u * a.y + 2 * u * t * b.y + t * t * c.y,
    u * u * a.z + 2 * u * t * b.z + t * t * c.z,
  );
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
