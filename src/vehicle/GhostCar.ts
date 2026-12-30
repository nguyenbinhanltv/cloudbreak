import { Color, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, type Group, type PerspectiveCamera, type Vector3 } from 'three';
import type { AssetManager } from '../core/AssetManager';
import { VEHICLES, type VehicleSpec } from '../config/VehicleConfig';
import type { VehicleTelemetry } from '../core/types';
import type { GhostRun } from '../racing/Ghost';
import { restingTelemetry } from './restingTelemetry';
import { VehicleModel, type VehicleModelOptions } from './VehicleModel';

/** Closer to the player than this the ghost fades, so that it never hides the road. Metres. */
const FADE_NEAR = 5;
const FADE_FAR = 16;

const VERTEX = /* glsl */ `
varying vec3 vNormalV;
varying vec3 vToEye;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
  vNormalV = normalMatrix * normal;
  vToEye = -mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uStrength;
uniform float uBody;
varying vec3 vNormalV;
varying vec3 vToEye;
#include <common>
#include <fog_pars_fragment>
void main() {
  float rim = 1.0 - abs( dot( normalize( vNormalV ), normalize( vToEye ) ) );
  gl_FragColor = vec4( uColor * ( 0.35 + 1.4 * rim * rim ), uStrength * mix( uBody, 0.76, rim * rim ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** Light on dark asphalt; on snow, where light is lost, deep colour and more of it. */
const LIGHT = { color: new Color(0.82, 0.95, 1.1), body: 0.14 };
const ON_SNOW = { color: new Color(0.02, 0.5, 0.36), body: 0.55 };

/** The best run so far, driven again by a car of light. It touches nothing and casts no shadow. */
export class GhostCar {
  private readonly telemetry: VehicleTelemetry;
  private readonly material = new ShaderMaterial({
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uColor: { value: new Color() }, uStrength: { value: 0 }, uBody: { value: 0 } },
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, fog: true,
  });
  run: GhostRun | null = null;

  private constructor(private readonly model: VehicleModel, spec: VehicleSpec, /** Of the run's record, also when that car has left the game. */ readonly vehicleId: string) {
    this.telemetry = restingTelemetry(spec);
    model.root.name = 'ghost';
    model.root.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      mesh.material = this.material;
      mesh.castShadow = mesh.receiveShadow = false;
      mesh.renderOrder = 2;
      mesh.onBeforeRender = () => {};
    });
    model.root.visible = false;
  }

  static async load(assets: AssetManager, quality: VehicleModelOptions['quality'], vehicleId: string): Promise<GhostCar> {
    const spec = VEHICLES.find((v) => v.id === vehicleId) ?? VEHICLES[0];
    return new GhostCar(await VehicleModel.load(assets, { modelPath: spec.modelPath, paintHex: '#ffffff', detail: 'opponent', quality }), spec, vehicleId);
  }

  get root(): Group {
    return this.model.root;
  }

  /** To be driven against, on this ground. */
  start(run: GhostRun | null, snow: boolean): void {
    this.run = run;
    const { color, body } = snow ? ON_SNOW : LIGHT;
    this.material.uniforms.uColor.value.copy(color);
    this.material.uniforms.uBody.value = body;
  }

  /** `time` is the race clock; the ghost waits on the line before the start and leaves when its run is over. */
  update(dt: number, time: number, camera: PerspectiveCamera, player: Vector3): void {
    const { run, telemetry: t, root } = this;
    root.visible = false;
    if (!run || time < 0 || time > run.duration) return;
    const speed = run.at(time, t.position, t.quaternion);
    const { wheelRadiusFront, wheelRadiusRear } = t.spec.dims;
    t.wheels.forEach((wheel, i) => (wheel.spin += (speed / (i < 2 ? wheelRadiusFront : wheelRadiusRear)) * dt));
    const near = Math.min(1, Math.max(0, (player.distanceTo(t.position) - FADE_NEAR) / (FADE_FAR - FADE_NEAR)));
    const strength = near * Math.min(1, (run.duration - time) / 0.6);
    this.material.uniforms.uStrength.value = strength;
    if (strength < 0.01) return;
    root.visible = true;
    this.model.update(dt, t, camera.position);
  }

  dispose(): void {
    this.model.root.removeFromParent();
    this.model.dispose();
    this.material.dispose();
  }
}
