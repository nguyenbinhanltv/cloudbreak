import type { VehicleCard } from '../core/types';
import { say, t } from '../i18n';
import { HATS, type HatId } from '../racing/hats';
import { chooseCar, compare, STATS } from './cars';
import { button, heading, optionButton, RadioGroup } from './controls';
import { fill, h, named } from './dom';
import { titleCase } from './format';
import { hatIcon } from './hatIcons';
import { paintOf, vehicleOf } from './MainMenu';
import type { Screen, Shell } from './screen';

/** Long names get a smaller size instead of a third line. */
function showName(el: HTMLElement, v: VehicleCard): void {
  el.textContent = titleCase(v.name);
  el.dataset.long = v.name.length > 11 ? '1' : '';
}

/** The cars by name in a row. Q and E or the shoulder buttons go through them from anywhere on the page. */
class CarPicker {
  /** Null with a single car: there is nothing to choose, only something to look at. */
  readonly el: HTMLElement | null = null;
  private readonly group: RadioGroup | null = null;

  /** `changed`: called with the car that was chosen before. */
  constructor(private readonly shell: Shell, private readonly changed: (before: VehicleCard) => void) {
    const { vehicles } = shell.catalog;
    if (vehicles.length < 2) return;
    const names = vehicles.map((v) => optionButton(titleCase(v.name), 'vi'));
    const list = h('div', { class: 'options', 'aria-label': t.cars.list }, ...names);
    this.group = new RadioGroup(list, names, 0, (i) => this.take(vehicles[i]));
    this.el = h('div', 'row row-cars', list);
  }

  get focusTarget(): HTMLElement | null {
    return this.group?.current ?? null;
  }

  show(): void {
    this.group?.set(this.shell.catalog.vehicles.indexOf(vehicleOf(this.shell)));
  }

  step(by: 1 | -1): void {
    const { catalog: { vehicles }, actions } = this.shell;
    if (!this.group) return;
    const inside = this.group.current === document.activeElement;
    this.take(vehicles[(vehicles.indexOf(vehicleOf(this.shell)) + by + vehicles.length) % vehicles.length]);
    // The focus makes its own sound when it moves.
    if (inside) this.focusTarget!.focus({ preventScroll: true });
    else actions.uiSound('move');
  }

  private take(car: VehicleCard): void {
    const before = vehicleOf(this.shell);
    const { selection, paints, actions } = this.shell;
    chooseCar(selection, paints, car);
    this.show();
    this.changed(before);
    actions.previewVehicle(selection.vehicleId, selection.paintId);
  }
}

/** Paint samples, tall and narrow like the cards of a paint shop. */
class PaintPicker {
  readonly el: HTMLElement;
  private readonly name = h('span', 'paint-name');
  private readonly group: RadioGroup;

  constructor(private readonly shell: Shell) {
    const chips = shell.catalog.paints.map((p) => {
      const chip = h('button', { type: 'button', class: 'chip', 'aria-label': say(p.name), title: say(p.name), 'data-sound': 'none' });
      chip.style.setProperty('--paint', p.hex);
      return chip;
    });
    const row = h('div', { class: 'chips', 'aria-label': t.cars.paint }, ...chips);
    this.group = new RadioGroup(row, chips, 0, (i) => {
      const { selection, paints, catalog, actions } = shell;
      selection.paintId = paints[selection.vehicleId] = catalog.paints[i].id;
      this.show();
      actions.previewVehicle(selection.vehicleId, selection.paintId);
    });
    this.el = h('div', 'paints', h('p', 'paint-label', t.cars.paint, this.name), row);
  }

  get focusTarget(): HTMLElement | null {
    return this.group.current ?? null;
  }

  show(): void {
    const paint = paintOf(this.shell);
    this.group.set(this.shell.catalog.paints.indexOf(paint));
    this.name.textContent = say(paint.name);
  }
}

/** The hats of the snowmen, for the roof. Not there before the first one has come; after that the missing ones stand behind as shadows. */
class HatPicker {
  readonly el = h('div', 'hats');
  private readonly name = h('span', 'paint-name');

  constructor(private readonly shell: Shell) {}

  show(): void {
    const { hats, actions } = this.shell;
    this.el.hidden = hats.length === 0;
    if (this.el.hidden) return;
    const own: (HatId | null)[] = [null, ...HATS.filter((id) => hats.includes(id))];
    const label = (id: HatId | null): string => (id ? t.snow.hats[id].replace(/^./, (first) => first.toUpperCase()) : t.cars.noHat);
    const chips = own.map((id) => h('button', { type: 'button', class: 'hat-chip', 'aria-label': label(id), title: label(id), 'data-sound': 'none' }, id ? hatIcon(id) : h('i', 'hat-none')));
    const missing = HATS.filter((id) => !hats.includes(id)).map((id) => h('span', { class: 'hat-chip', 'data-missing': true, 'aria-hidden': 'true' }, hatIcon(id)));
    const row = h('div', { class: 'hat-row', 'aria-label': t.cars.hat }, ...chips);
    const name = (): void => void (this.name.textContent = label(this.shell.hat()));
    new RadioGroup(row, chips, own.indexOf(this.shell.hat()), (i) => {
      actions.wearHat(own[i]);
      name();
    });
    name();
    fill(this.el, h('p', 'paint-label', `${t.cars.hat} ${hats.length}/${HATS.length}`, this.name), h('div', 'hat-shelf', row, ...missing));
  }
}

/** Bars and figures of a car. Next to the car that was shown before, every line says what was won or lost. */
class StatTable {
  readonly el: HTMLElement;
  private readonly rows: { el: HTMLElement; bar: HTMLElement; gap: HTMLElement; change: HTMLElement; value: HTMLElement }[] = [];
  private readonly note = h('p', 'stats-note');

  constructor() {
    const lines = STATS.map((key) => {
      const bar = h('i');
      const gap = h('b');
      const change = h('span', 'stat-change');
      const value = h('span', null);
      const el = h('div', 'stat', h('dt', null, t.cars[key]), h('dd', null, change, value), h('span', { class: 'stat-bar', 'aria-hidden': 'true' }, bar, gap));
      this.rows.push({ el, bar, gap, change, value });
      return el;
    });
    this.el = h('div', 'stats-block', h('dl', 'stats', ...lines), this.note);
  }

  show(car: VehicleCard, before: VehicleCard | null): void {
    this.note.textContent = before ? t.cars.against(titleCase(before.name)) : '';
    this.el.dataset.compared = before ? '1' : '';
    compare(car, before).forEach(({ share, was, figure, change, unit, verdict }, i) => {
      const row = this.rows[i];
      row.value.textContent = figure + unit;
      // On a phone there is only room for the bare number.
      fill(row.change, change, change && h('small', null, unit));
      row.bar.style.transform = `scaleX(${share})`;
      row.gap.style.left = `${Math.min(share, was) * 100}%`;
      row.gap.style.width = `${Math.abs(share - was) * 100}%`;
      row.el.dataset.change = verdict;
    });
  }
}

/** "Choose car": list, figures and paint. The car itself stands in the live garage on the right. */
export class VehiclesScreen implements Screen {
  readonly el: HTMLElement;
  private readonly name = named('h3', 'car-name', '');
  private readonly tagline = h('p', 'car-tagline');
  private readonly stats = new StatTable();
  private readonly cars: CarPicker;
  private readonly paints: PaintPicker;
  private readonly done: HTMLButtonElement;

  constructor(private readonly shell: Shell) {
    this.cars = new CarPicker(shell, (before) => this.show(before));
    this.paints = new PaintPicker(shell);
    this.done = button(t.cars.choose, () => shell.back(), { kind: 'primary' });
    this.el = h('section', { class: 'page page-vehicles', 'aria-label': t.cars.title },
      h('div', 'column',
        heading(t.cars.title, () => shell.back()),
        this.cars.el,
        h('div', { class: 'car-card', 'aria-live': 'polite' }, this.name, this.tagline),
        this.stats.el, this.paints.el),
      h('div', 'actions', this.done),
    );
  }

  first(): HTMLElement | null {
    return this.cars.focusTarget ?? this.paints.focusTarget;
  }

  opened(): void {
    this.shell.actions.setGarage('cars');
    this.show(null);
  }

  closed(): void {
    this.shell.actions.setGarage('menu');
  }

  tab(step: 1 | -1): void {
    this.cars.step(step);
  }

  back(): void {
    this.shell.back();
  }

  private show(before: VehicleCard | null): void {
    const v = vehicleOf(this.shell);
    this.cars.show();
    showName(this.name, v);
    this.tagline.textContent = say(v.tagline);
    this.stats.show(v, before);
    this.paints.show();
  }
}

/** "Garage": the car alone, with its name and paints along the bottom edge. */
export class GarageScreen implements Screen {
  readonly el: HTMLElement;
  private readonly name = named('h2', 'car-name', '');
  private readonly tagline = h('p', 'car-tagline');
  private readonly cars: CarPicker;
  private readonly paints: PaintPicker;
  private readonly hats: HatPicker;

  constructor(private readonly shell: Shell) {
    this.cars = new CarPicker(shell, () => this.show());
    this.paints = new PaintPicker(shell);
    this.hats = new HatPicker(shell);
    this.el = h('section', { class: 'page page-garage', 'aria-label': t.cars.garage },
      heading(t.cars.garage, () => shell.back()),
      h('footer', 'garage-foot',
        h('div', 'garage-car', this.cars.el, h('div', { class: 'car-card', 'aria-live': 'polite' }, this.name, this.tagline)),
        h('div', 'garage-looks', this.hats.el, this.paints.el)),
    );
  }

  first(): HTMLElement | null {
    return this.cars.focusTarget ?? this.paints.focusTarget;
  }

  opened(): void {
    this.shell.actions.setGarage('garage');
    this.hats.show();
    this.show();
  }

  closed(): void {
    this.shell.actions.setGarage('menu');
  }

  tab(step: 1 | -1): void {
    this.cars.step(step);
  }

  back(): void {
    this.shell.back();
  }

  private show(): void {
    const v = vehicleOf(this.shell);
    this.cars.show();
    showName(this.name, v);
    this.tagline.textContent = say(v.tagline);
    this.paints.show();
  }
}
