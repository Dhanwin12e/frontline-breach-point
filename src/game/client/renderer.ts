import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import type { MapDef } from "../sim/mapbuilder";
import type { Settings } from "./settings";

const FinalShader = {
  uniforms: { tDiffuse: { value: null }, uBlur: { value: new THREE.Vector2() }, uVignette: { value: 1 }, uTime: { value: 0 }, uHurt: { value: 0 }, uAspect: { value: 1.7 } },
  vertexShader: "varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uBlur; uniform float uVignette, uTime, uHurt; varying vec2 vUv;
    float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      if (dot(uBlur,uBlur) > 1e-8) {
        vec3 acc = c.rgb;
        for (int i=1;i<=6;i++){ float t=(float(i)/6.0-0.5); acc += texture2D(tDiffuse, vUv + uBlur*t).rgb; }
        c.rgb = acc/7.0;
      }
      float d = distance(vUv, vec2(0.5));
      c.rgb *= 1.0 - smoothstep(0.45, 0.85, d) * 0.38 * uVignette;
      c.rgb = (c.rgb - 0.5) * 1.045 + 0.5;
      float l = dot(c.rgb, vec3(0.299,0.587,0.114));
      c.rgb = mix(c.rgb, vec3(l*0.9, l*0.25, l*0.2), uHurt * smoothstep(0.15, 0.7, d));
      c.rgb += (h(vUv*1000.0+fract(uTime))-0.5)*0.018;
      gl_FragColor = c;
    }`,
};

export class Engine {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(78, 1, 0.05, 400);
  viewScene = new THREE.Scene();
  viewCamera = new THREE.PerspectiveCamera(54, 1, 0.01, 10);
  sun = new THREE.DirectionalLight(0xffffff, 3);
  viewSun = new THREE.DirectionalLight(0xffffff, 2);
  private composer!: EffectComposer;
  final!: ShaderPass;
  private settings!: Settings;
  private env: THREE.Texture | null = null;
  baseExposure = 1;

  constructor(public canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.add(this.sun, this.sun.target);
    this.viewScene.add(this.viewSun, this.viewSun.target, new THREE.HemisphereLight(0xcfe0ff, 0x4a4035, 0.5));
    this.viewSun.position.set(-1, 2, 1);
  }

  setEnvironment(map: MapDef, hdr: THREE.DataTexture) {
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.env?.dispose();
    this.env = pm.fromEquirectangular(hdr).texture;
    pm.dispose();
    this.scene.environment = this.env;
    this.scene.environmentIntensity = map.envIntensity;
    this.scene.background = hdr;
    this.scene.backgroundIntensity = map.id === "ironyard" ? 0.38 : 0.9;
    this.viewScene.environment = this.env;
    this.scene.fog = new THREE.FogExp2(map.fog.color, map.fog.density);
    this.baseExposure = map.exposure;
    this.renderer.toneMappingExposure = map.exposure;
    this.sun.color.setHex(map.sun.color);
    this.viewSun.color.setHex(map.sun.color);
    this.sun.intensity = map.sun.intensity;
    this.sun.position.set(map.sun.x, map.sun.y, map.sun.z);
    const ext = Math.hypot(map.bounds.x1, map.bounds.z1) + 2;
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -ext; c.right = c.top = ext; c.near = 1; c.far = 110;
    c.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.07;
    this.sun.shadow.radius = 2;
  }

  apply(s: Settings) {
    this.settings = s;
    const size = { off: 0, low: 1024, medium: 2048, high: 3072, ultra: 4096 }[s.shadows];
    const changed = this.renderer.shadowMap.enabled !== size > 0;
    this.renderer.shadowMap.enabled = size > 0;
    this.sun.castShadow = size > 0;
    if (size && this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    if (changed) this.scene.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.Material).needsUpdate = true; });
    this.camera.far = { near: 70, medium: 140, far: 400 }[s.viewDistance];
    this.scene.getObjectByName("grass")?.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.count = Math.floor(o.userData.max * { low: 0.15, medium: 0.55, high: 1 }[s.effects]);
    });
    this.build();
  }

  private build() {
    const s = this.settings;
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    const ratio = Math.min(devicePixelRatio, 1.5) * s.renderScale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.composer?.passes.forEach((p) => p.dispose());
    this.composer?.dispose();
    const target = new THREE.WebGLRenderTarget(w * ratio, h * ratio, { type: THREE.HalfFloatType, samples: s.aa === "msaa" ? 4 : 0 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (s.ao) {
      const ao = new GTAOPass(this.scene, this.camera, w, h);
      ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.5, thickness: 1.2, scale: 1.1, samples: 12 });
      ao.blendIntensity = 0.85;
      this.composer.addPass(ao);
    }
    const view = new RenderPass(this.viewScene, this.viewCamera);
    view.clear = false;
    view.clearDepth = true;
    this.composer.addPass(view);
    if (s.bloom) this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.28, 0.55, 1.15));
    this.composer.addPass(new OutputPass());
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);
    if (s.aa !== "off") this.composer.addPass(new SMAAPass());
    this.camera.aspect = this.viewCamera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewCamera.updateProjectionMatrix();
  }

  resize() { if (this.settings) this.build(); }

  render(dt: number) {
    this.final.uniforms.uTime.value += dt;
    this.composer.render(dt);
  }

  dispose() {
    this.composer?.passes.forEach((p) => p.dispose());
    this.composer?.dispose();
    this.sun.shadow.map?.dispose();
    this.env?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
