import { Group, PerspectiveCamera, Vector3, type Object3D, type Scene } from 'three';
import type { GameEventMap, GameEventName, VehicleTelemetry } from '../../core/types';
import { MOST_SLIDES, SAOLA, type SnowHunt } from '../../racing/SnowHunt';
import { t } from '../../i18n';
import type { GiftHeap } from '../../racing/gifts';
import type { RoadPath } from '../../world/RoadPath';
import type { GhostRun } from '../../racing/Ghost';
import { BestTracks } from './BestTracks';
import { Blossom } from './Blossom';
import { Coat } from './Coat';
import type { Dragon } from './Dragon';
import { DragonShow } from './DragonShow';
import { Front } from './Front';
import { Heaps } from './Heaps';
import { Omen } from './Omen';
import { Pennants } from './Pennants';
import { Pheasant } from './Pheasant';
import { Prints } from './Prints';
import { Saola } from './Saola';
import { Slides } from './Slides';
import { Snowman } from './Snowman';
import type { SnowStage } from './stage';

/** Everything of the snow mode that can be seen: heaps, hoofprints, slides, the avalanche and the saola. Follows the rules in SnowHunt. */
export class SnowScene {
  private readonly group = new Group();
  private readonly heaps: Heaps;
  private readonly slides: Slides;
  private readonly prints: Prints;
  private readonly front: Front;
  private readonly omen: Omen;
  private readonly man: Snowman;
  private readonly pennants: Pennants;
  /** Those that stand in the snow by now: they come when the run begins. */
  private gifts: readonly GiftHeap[] = [];
  private readonly coat: Coat;
  private readonly saola = new Saola();
  private readonly bird: Pheasant;
  private readonly dragon: DragonShow;
  readonly best: BestTracks;
  /** Only made in the week of Tết. */
  private blossom: Blossom | null = null;
  private hunt: SnowHunt | null = null;
  private readonly spot = new Vector3();
  private time = 0;
  private met = false;
  /** Looks back while the avalanche is coming, for the mirror. */
  readonly backward = new PerspectiveCamera(30, 4, 0.5, 32000);

  constructor(
    scene: Scene,
    private readonly path: RoadPath,
    private readonly stage: SnowStage,
    private readonly detail: { heaps: number; mirror: boolean },
    private readonly heightAt: (x: number, z: number) => number,
    dragon: Dragon | null,
  ) {
    this.group.name = 'snow-secrets';
    this.heaps = new Heaps(path, stage, detail.heaps);
    this.man = new Snowman(path, this.heaps);
    this.pennants = new Pennants(path);
    this.coat = new Coat(stage);
    this.slides = new Slides(path, stage, MOST_SLIDES);
    this.prints = new Prints(path, stage.uniforms);
    this.front = new Front(path, stage);
    this.omen = new Omen(path, stage, Math.round(22 + 26 * stage.amount), heightAt);
    this.bird = new Pheasant(path, this.heaps, stage);
    this.dragon = new DragonShow(path, stage, this.heaps, dragon, heightAt, detail.mirror);
    this.best = new BestTracks(path, stage.uniforms);
    this.group.add(this.best.mesh, this.bird.group, this.dragon.group, this.heaps.group, this.slides.group, this.prints.group, this.front.mesh, this.omen.mesh, this.man.root, this.pennants.group, this.saola.root);
    scene.add(this.group);
  }

  /** The snow of a new run, or nothing at all in the other modes. `car`: the player's, where a hat goes on its roof and how much snow it carries. `best`: the run of today that is driven against. */
  start(hunt: SnowHunt | null, car: { roof: Object3D; snow: { value: number } } | null = null, best: GhostRun | null = null): void {
    this.hunt = hunt;
    this.group.visible = hunt !== null;
    this.saola.hide();
    this.time = 0;
    this.met = false;
    this.heaps.start(hunt?.piles ?? []);
    this.pennants.start((this.gifts = []), '');
    this.slides.start(hunt?.slides ?? []);
    this.prints.start(hunt?.trails ?? [], hunt?.kind === 'night' ? 1.7 : 1);
    this.front.start();
    this.man.start(hunt, car?.roof ?? null);
    this.best.start(hunt && best);
    this.bird.start(hunt?.flight ?? null, hunt?.kind === 'night' ? 2.4 : 1);
    this.dragon.start(hunt?.dragon ?? null, hunt?.kind === 'night' ? 1 : hunt?.kind === 'dusk' ? 0.4 : 0);
    this.coat.start(hunt && car ? car.snow : null);
    this.omen.start(hunt?.kind === 'night');
    if (hunt?.tet && !this.blossom) this.group.add((this.blossom = new Blossom(this.path, this.stage, this.detail.heaps, this.heightAt)).group);
    if (this.blossom) this.blossom.group.visible = !!hunt?.tet;
  }

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K], player: VehicleTelemetry): void {
    if (!this.hunt) return;
    const event = { name, payload } as { [N in GameEventName]: { name: N; payload: GameEventMap[N] } }[GameEventName];
    if (event.name === 'snow:pile') {
      const pile = this.hunt.piles.find((p) => p.s === event.payload.s && p.d === event.payload.d);
      if (pile) this.heaps.burst(pile, player.velocity.x, player.velocity.z);
      if (event.payload.kind === 'rock') this.coat.knock(player);
    } else if (event.name === 'snow:saola') this.stand(event.payload.phase === 'met' ? SAOLA.meets : SAOLA.glimpse, event.payload.phase === 'met');
    else if (event.name === 'snow:man') event.payload.phase === 'hit' ? this.man.burst(player) : this.man.wear();
    else if (event.name === 'snow:gift') {
      const heap = event.payload.phase === 'dug' && this.gifts.find(({ gift }) => gift.id === event.payload.id);
      if (!heap) return;
      this.heaps.burst(heap.pile, player.velocity.x, player.velocity.z);
      this.pennants.burst(heap, player.velocity.x, player.velocity.z);
    } else if (event.name === 'snow:dig') {
      this.front.shake(player, event.payload.side, event.payload.phase === 'free');
      if (event.payload.phase === 'free') this.coat.dugOut();
    }
    else if (event.name === 'snow:bird') {
      const { phase, s, d } = event.payload;
      if (phase === 'rises') this.bird.rise(player);
      else if (phase === 'feather') this.bird.catch(s, d, player.velocity);
    } else if (event.name === 'snow:omen') this.omen[event.payload.phase === 'birds' ? 'rouse' : 'crack']();
    else if (event.name === 'snow:avalanche') {
      const { phase } = event.payload;
      if (phase === 'buried') this.front.bury(player.position.x, player.position.y, player.position.z);
      else if (phase !== 'start') this.front.release(player, phase === 'close');
    }
  }

  /** Beside the road: close by when it has come to meet the car, further up when it only looks. */
  private stand(s: number, near: boolean): void {
    const { path, spot, saola } = this;
    const right = near ? SAOLA.side : SAOLA.glimpseSide;
    const edge = path.lookup(right > 0 ? path.halfRight : path.halfLeft, s) + (near ? 0 : path.def.shoulder);
    path.toWorld(s, Math.sign(right) * (edge + Math.abs(right)), spot);
    if (!near) spot.y = this.heightAt(spot.x, spot.z);
    this.met = near;
    const h = path.lookup(path.heading, s);
    // Side on, a little towards those who come.
    saola.place(spot.x, spot.y - 0.02, spot.z, h + Math.sign(right) * 2.15);
  }

  update(dt: number, eye: { x: number; z: number }, player: VehicleTelemetry): void {
    const { hunt, path } = this;
    if (!hunt) return;
    this.time += dt;
    const { s } = player;
    if (this.gifts !== hunt.gifts) this.flag(hunt.gifts);
    this.pennants.update(dt, s);
    this.heaps.update(dt, s, hunt.clock);
    this.slides.update(dt, s);
    this.prints.update(s, this.met ? this.saola.root.position : null, this.time);
    const seen = path.nearest(eye.x, eye.z, 60, player.position.y)?.s ?? s;
    this.front.update(dt, hunt.avalanche, seen, hunt.snapshot.danger, hunt.snapshot.fled !== null, player);
    this.omen.update(dt);
    if (hunt.tet) this.blossom?.update(s);
    this.man.update(dt, player);
    this.bird.update(dt, player);
    this.dragon.update(dt, hunt.avalanche.s, player);
    this.best.update(s);
    this.coat.update(dt, player);
    this.saola.update(dt, player.position);
  }

  /** What other players have buried. */
  private flag(gifts: readonly GiftHeap[]): void {
    this.gifts = gifts;
    this.heaps.add(gifts.map(({ pile }) => pile));
    this.pennants.start(gifts, t.snow.gifts.somebody);
  }

  /** What the driver cannot help looking at: the saola, from when it is there until the car has passed it. Null most of the time. */
  wonder(s: number): Vector3 | null {
    return this.met && s < SAOLA.meets - 3 ? this.saola.root.position : null;
  }

  /** Points the mirror's camera at the road behind the car. False when there is nothing to see in it. */
  lookBack(player: VehicleTelemetry, aspect: number): boolean {
    const { hunt, path, backward, spot } = this;
    if (!hunt || (hunt.snapshot.gap === null && hunt.snapshot.fled === null)) return false;
    path.toWorld(player.s - 2.5, player.d * 0.7, spot);
    backward.position.set(spot.x, spot.y + 2.1, spot.z);
    path.toWorld(Math.max(path.sMin, player.s - 40), 0, spot);
    backward.up.set(0, 1, 0);
    backward.lookAt(spot.x, spot.y + 3.2, spot.z);
    if (backward.aspect !== aspect) {
      backward.aspect = aspect;
      backward.updateProjectionMatrix();
    }
    backward.updateMatrixWorld();
    return true;
  }

  /** Everything once in front of the camera, so that no shader is made and no buffer sent for the first time during the run. */
  showAll(at: Vector3): void {
    if (!this.hunt) return;
    for (const part of [this.heaps, this.slides, this.prints, this.front, this.omen, this.man, this.pennants, this.bird, this.dragon]) part.showAll(at);
    this.best.showAll();
    this.blossom?.showAll(at);
    this.saola.place(at.x, at.y, at.z, 0);
  }

  dispose(): void {
    for (const part of [this.heaps, this.slides, this.prints, this.front, this.omen, this.man, this.pennants, this.saola, this.bird, this.dragon, this.best]) part.dispose();
    this.blossom?.dispose();
    this.group.removeFromParent();
  }
}
