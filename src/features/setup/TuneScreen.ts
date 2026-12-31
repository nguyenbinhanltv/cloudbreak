import { VEHICLES } from '../../config/VehicleConfig';
import { t } from '../../i18n';
import { button, ChoiceRow, heading, RadioGroup, SliderRow } from '../../ui/controls';
import { fill, h, named } from '../../ui/dom';
import { formatDecimal, formatInt, titleCase } from '../../ui/format';
import { vehicleOf } from '../../ui/MainMenu';
import type { Direction } from '../../ui/nav';
import type { Screen, Shell } from '../../ui/screen';
import { counts, DIALS, figures, LIVERIES, NEUTRAL, RIMS, STEPS, TRIMS, type CarSetup, type Dial, type LiveryId, type RimId, type TrimId } from './setup';
import './tune.css';

/** The colour of the rims that every car comes with, as they look in the light of the garage. */
const GRAPHITE = '#4a4c50';

/** Samples of colours in a row, the name of the chosen one beside the label. */
class ChipRow<T extends string | null> {
  readonly el: HTMLElement;
  private readonly name = h('span', 'paint-name');
  readonly group: RadioGroup;

  constructor(label: string, private readonly colours: readonly { value: T; hex: string; name: string }[], change: (value: T) => void) {
    const chips = colours.map(({ hex, name }) => {
      const chip = h('button', { type: 'button', class: 'chip', 'aria-label': name, title: name, 'data-sound': 'none' });
      chip.style.setProperty('--paint', hex);
      return chip;
    });
    const row = h('div', { class: 'chips', 'aria-label': label }, ...chips);
    this.group = new RadioGroup(row, chips, 0, (i) => change(colours[i].value));
    this.el = h('div', 'paints', h('p', 'paint-label', label, this.name), row);
  }

  /** Up and down go from one row to the other, which stands beside it. */
  leadsTo(other: { group: RadioGroup }, dir: Direction): void {
    this.el.addEventListener('navmove', (event) => {
      const { current } = other.group;
      if ((event as CustomEvent<Direction>).detail !== dir || !current) return;
      event.preventDefault();
      current.focus({ preventScroll: true });
      current.scrollIntoView({ block: 'nearest' });
    });
  }

  set(value: T): void {
    const i = Math.max(0, this.colours.findIndex((c) => c.value === value));
    this.group.set(i);
    this.name.textContent = this.colours[i].name;
  }
}

/** "Car setup": four dials on the left with what they do to the figures of the car, then rims and livery. The car stands on the right. */
export class TuneScreen implements Screen {
  readonly el: HTMLElement;
  private readonly name = named('p', 'heading-detail', '');
  private readonly facts = h('dl', 'facts');
  /** What the dial under the hand does. */
  private readonly note = h('p', { class: 'tune-note', 'aria-live': 'polite' });
  private readonly snow = h('p', 'tune-snow', t.tune.snow);
  private readonly dials: Record<Dial, SliderRow>;
  private readonly rims: ChipRow<RimId | null>;
  private readonly livery: ChoiceRow<LiveryId | null>;
  private readonly trim: ChipRow<TrimId>;
  private setup: CarSetup = NEUTRAL;

  constructor(private readonly shell: Shell) {
    const { tune } = t;
    this.dials = Object.fromEntries(DIALS.map((dial) => {
      const { label, steps, note } = tune.dials[dial];
      const row = new SliderRow({
        label, min: -STEPS, max: STEPS, step: 1, value: 0, mark: 0, format: (value) => steps[value + STEPS],
        // A finger on the glass does not give the focus everywhere.
        change: (value) => {
          this.note.textContent = note;
          this.change({ [dial]: value });
        },
      });
      row.input.addEventListener('focus', () => (this.note.textContent = note));
      return [dial, row];
    })) as Record<Dial, SliderRow>;
    this.rims = new ChipRow<RimId | null>(tune.rims, [
      { value: null, hex: GRAPHITE, name: tune.rimNames.standard },
      ...(Object.keys(RIMS) as RimId[]).map((value) => ({ value, hex: RIMS[value], name: tune.rimNames[value] })),
    ], (rims) => this.change({ rims }));
    this.livery = new ChoiceRow<LiveryId | null>({
      label: tune.livery, value: null, change: (livery) => this.change({ livery }),
      options: [{ value: null, label: tune.liveries.none }, ...LIVERIES.map((value) => ({ value, label: tune.liveries[value] }))],
    });
    this.trim = new ChipRow<TrimId>(tune.trim, (Object.keys(TRIMS) as TrimId[]).map((value) => ({ value, hex: TRIMS[value], name: tune.trims[value] })), (trim) => this.change({ trim }));
    this.trim.leadsTo(this.rims, 'down');
    this.rims.leadsTo(this.trim, 'up');
    this.el = h('section', { class: 'page page-tune', 'aria-label': tune.title },
      h('div', 'column',
        heading(tune.title, () => shell.back(), this.name),
        this.facts,
        h('div', 'rows', ...DIALS.map((dial) => this.dials[dial].el)),
        this.note,
        this.snow,
        h('div', 'rows', this.livery.el),
        h('div', 'tune-colours', this.trim.el, this.rims.el)),
      h('div', 'actions', button(tune.done, () => shell.back(), { kind: 'primary' }), button(tune.reset, () => this.change(NEUTRAL))),
    );
  }

  first(): HTMLElement | null {
    return this.dials.gears.input;
  }

  opened(): void {
    this.shell.actions.setGarage('tune');
    this.setup = this.shell.setups.of(vehicleOf(this.shell).id);
    this.snow.hidden = counts(this.shell.selection.mode);
    this.note.textContent = t.tune.dials.gears.note;
    this.show();
  }

  closed(): void {
    this.shell.actions.setGarage('menu');
  }

  back(): void {
    this.shell.back();
  }

  private change(part: Partial<CarSetup>): void {
    const { selection, setups, actions } = this.shell;
    this.setup = { ...this.setup, ...part };
    setups.keep(selection.vehicleId, this.setup);
    this.show();
    if ('rims' in part || 'livery' in part || 'trim' in part) actions.previewVehicle(selection.vehicleId, selection.paintId);
  }

  private show(): void {
    const { setup } = this;
    const car = vehicleOf(this.shell);
    this.name.textContent = titleCase(car.name);
    for (const dial of DIALS) this.dials[dial].set(setup[dial]);
    this.rims.set(setup.rims);
    this.livery.set(setup.livery);
    this.trim.set(setup.trim);
    this.trim.el.dataset.off = setup.livery ? '' : '1';
    const spec = VEHICLES.find((v) => v.id === car.id) ?? VEHICLES[0];
    const now = figures(spec, setup);
    const fact = (label: string, value: string, change: number, text: string): HTMLElement =>
      h('div', 'fact', h('dt', null, label), h('dd', null, value, change !== 0 && h('small', { 'data-better': String(change > 0) }, text)));
    const faster = now.topSpeedKmh - spec.topSpeedKmh;
    // Taken from the figures as they are written, so that they add up.
    const later = Math.round(now.zeroToHundred * 10) / 10 - spec.zeroToHundred;
    const signed = (value: number, text: string): string => `${value > 0 ? '+' : ''}${text}`;
    fill(this.facts,
      fact(t.cars.speed, `${formatInt(now.topSpeedKmh)} km/h`, faster, signed(faster, formatInt(faster))),
      fact(t.cars.acceleration, `${formatDecimal(now.zeroToHundred)} ${t.secondsUnit}`, Math.abs(later) < 0.05 ? 0 : -later, signed(later, formatDecimal(later))));
  }
}
