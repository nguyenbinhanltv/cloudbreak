import { Color, type Matrix4, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, type Group, type PerspectiveCamera } from 'three';
import type { AssetManager } from '../core/AssetManager';
import { VEHICLES, type VehicleSpec } from '../config/VehicleConfig';
import type { VehicleTelemetry } from '../core/types';
import { AMBER } from '../effects/fx-common';
import type { GlintSystem } from '../effects/fx-glints';
import type { Doings } from '../features/ghost/RunRecorder';
import type { GhostRun } from '../racing/Ghost';
import { MOVE_NORMAL, MOVE_PARS, MOVE_POSITION } from './materials/moves';
import { restingTelemetry } from './restingTelemetry';
import { VehicleModel, type VehicleModelOptions } from './VehicleModel';

/** Closer to the player than this the ghost fades, so that it never hides the road. Metres. */
const FADE_NEAR = 5;
const FADE_FAR = 16;

const VERTEX = /* glsl */ `
attribute vec4 aInfo;
${MOVE_PARS}
varying vec3 vNormalV;
varying vec3 vToEye;
#include <fog_pars_vertex>
void main() {
  vec3 transformed = position;
  vec3 objectNormal = normal;
  ${MOVE_NORMAL}
  ${MOVE_POSITION}
  vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
  vNormalV = normalMatrix * objectNormal;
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
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uColor: { value: new Color() }, uStrength: { value: 0 }, uBody: { value: 0 }, uMoves: { value: [] as Matrix4[] } },
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, fog: true,
  });
  run: GhostRun | null = null;
  private readonly doings: Doings = { steerAngle: 0, brake: false, boostLevel: 0, drifting: false };
  private readonly spots: [Vector3, Vector3] = [new Vector3(), new Vector3()];

  private constructor(private readonly model: VehicleModel, spec: VehicleSpec, /** Of the run's record, also when that car has left the game. */ readonly vehicleId: string) {
    this.telemetry = restingTelemetry(spec);
    this.material.uniforms.uMoves = model.moves;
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
    // Not every recording knows what its car did, and the last one may have ended on the brakes.
    this.doings.brake = this.doings.drifting = false;
    this.doings.steerAngle = this.doings.boostLevel = this.telemetry.steerAngle = 0;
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
    if (run.doings(time, this.doings)) t.steerAngle += (this.doings.steerAngle - t.steerAngle) * Math.min(1, 14 * dt);
    const { wheelRadiusFront, wheelRadiusRear } = t.spec.dims;
    t.wheels.forEach((wheel, i) => (wheel.spin += (speed / (i < 2 ? wheelRadiusFront : wheelRadiusRear)) * dt));
    const near = Math.min(1, Math.max(0, (player.distanceTo(t.position) - FADE_NEAR) / (FADE_FAR - FADE_NEAR)));
    const strength = near * Math.min(1, (run.duration - time) / 0.6);
    this.material.uniforms.uStrength.value = strength;
    if (strength < 0.01) return;
    root.visible = true;
    this.model.update(dt, t, camera.position);
  }

  /** Its lamps when it braked here, and its exhausts when it boosted. For this picture only; nothing where the recording does not know. */
  shine(glints: GlintSystem): void {
    if (!this.root.visible) return;
    const { doings, spots } = this;
    const strength = this.material.uniforms.uStrength.value as number;
    if (doings.brake) {
      this.model.getTaillights(spots);
      for (const { x, y, z } of spots) glints.glow(x, y, z, 0.34, 1.5 * strength, 0.09 * strength, 0.05 * strength);
    }
    if (doings.boostLevel > 0) {
      const light = (0.5 + 0.3 * doings.boostLevel) * strength;
      this.model.getExhausts(spots);
      for (const { x, y, z } of spots) glints.glow(x, y, z, 0.24 + 0.07 * doings.boostLevel, light * AMBER[0], light * AMBER[1], light * AMBER[2]);
    }
  }

  dispose(): void {
    this.model.root.removeFromParent();
    this.model.dispose();
    this.material.dispose();
  }
}
