import * as THREE from "three";
import { HorizontalBlurShader } from "three/addons/shaders/HorizontalBlurShader.js";
import { VerticalBlurShader } from "three/addons/shaders/VerticalBlurShader.js";

/**
 * Soft shadow where the equipment meets the floor. Drawn from below into a small target and
 * refreshed only when the model changes, so orbiting costs nothing.
 */
export class ContactShadow {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private a = new THREE.WebGLRenderTarget(512, 512);
  private b = new THREE.WebGLRenderTarget(512, 512);
  private camera = new THREE.OrthographicCamera();
  private depth = new THREE.MeshDepthMaterial({ depthTest: false, depthWrite: false });
  private h = new THREE.ShaderMaterial(HorizontalBlurShader);
  private v = new THREE.ShaderMaterial(VerticalBlurShader);
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.h);
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor() {
    this.depth.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace("gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );", "gl_FragColor = vec4( vec3( 0.0 ), 1.0 - fragCoordZ );");
    };
    for (const m of [this.h, this.v]) {
      m.uniforms = THREE.UniformsUtils.clone(m.uniforms);
      m.depthTest = false;
    }
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.a.texture, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }));
    this.mesh.rotation.x = -Math.PI / 2;
    // The shadow is photographed from below, so its image is mirrored front to back.
    const uv = this.mesh.geometry.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    this.mesh.position.y = 0.001;
    this.mesh.renderOrder = 1;
  }

  update(gl: THREE.WebGLRenderer, model: THREE.Object3D, box: THREE.Box3, reach: number, planes: THREE.Plane[]) {
    if (Boolean(this.depth.clippingPlanes) !== planes.length > 0) {
      this.depth.clippingPlanes = planes.length ? planes : null;
      this.depth.needsUpdate = true;
    }
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const w = size.x + reach * 3;
    const d = size.z + reach * 3;
    this.mesh.position.set(c.x, 0.001, c.z);
    this.mesh.scale.set(w, d, 1);
    Object.assign(this.camera, { left: -w / 2, right: w / 2, top: d / 2, bottom: -d / 2, near: 0, far: reach });
    this.camera.position.set(c.x, 0, c.z);
    this.camera.up.set(0, 0, 1);
    this.camera.lookAt(c.x, 1, c.z);
    this.camera.updateProjectionMatrix();
    const scene = new THREE.Scene();
    const parent = model.parent;
    scene.add(model);
    scene.overrideMaterial = this.depth;
    const keep = { target: gl.getRenderTarget(), alpha: gl.getClearAlpha(), shadow: gl.shadowMap.enabled, auto: gl.autoClear };
    gl.shadowMap.enabled = false;
    gl.autoClear = true;
    gl.setClearAlpha(0);
    gl.setRenderTarget(this.a);
    gl.render(scene, this.camera);
    scene.overrideMaterial = null;
    for (const px of [3.2, 1.4]) {
      this.pass(gl, this.h, this.a, this.b, px);
      this.pass(gl, this.v, this.b, this.a, px);
    }
    gl.setRenderTarget(keep.target);
    gl.setClearAlpha(keep.alpha);
    gl.shadowMap.enabled = keep.shadow;
    gl.autoClear = keep.auto;
    parent?.add(model);
  }

  private pass(gl: THREE.WebGLRenderer, m: THREE.ShaderMaterial, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, px: number) {
    m.uniforms.tDiffuse.value = from.texture;
    (m.uniforms.h ?? m.uniforms.v).value = px / 512;
    this.quad.material = m;
    gl.setRenderTarget(to);
    gl.render(this.quad, this.quadCam);
  }

  dispose() {
    [this.a, this.b, this.depth, this.h, this.v, this.quad.geometry, this.mesh.geometry, this.mesh.material].forEach((x) => x.dispose());
  }
}
