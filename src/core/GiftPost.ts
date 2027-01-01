import type { Gifts } from '../host/Host';
import { giftsFor, hearOf, newsOf, withDug, type Gift, type GiftLog } from '../racing/gifts';
import { dayOf } from '../racing/SnowHunt';

/** Milliseconds after which it is worth asking again, and after an answer that did not come. */
const FRESH = 4 * 60_000;
const AGAIN = 45_000;

/** Where the save keeps what belongs to it. */
interface Book {
  gifts: GiftLog;
  save(): void;
  /** Something has changed that is stored once there is time. */
  later(): void;
}

/**
 * The presents that players leave each other in the snow: fetches those of others before they are needed, hears what has
 * become of the own ones, and remembers both. Nothing waits for it. Without an answer there are no flags in the snow.
 */
export class GiftPost {
  /** There is something new to tell. */
  onNews: () => void = () => undefined;
  private others: readonly Gift[] = [];
  private next = -Infinity;
  private asking: Promise<void> | null = null;

  constructor(private readonly place: Gifts, private readonly book: Book) {}

  /** Asks the place, unless it has just been asked. Never rejects. */
  look(now = Date.now()): Promise<void> {
    if (now < this.next) return this.asking ?? Promise.resolve();
    this.next = now + FRESH;
    return (this.asking = this.ask(now).finally(() => (this.asking = null)));
  }

  private async ask(now: number): Promise<void> {
    const [others, own] = await Promise.all([this.place.others(), this.place.own()]);
    if (others) this.others = others;
    else this.next = now + AGAIN;
    if (!own) return;
    const before = JSON.stringify(this.book.gifts);
    const heard = hearOf(this.book.gifts, own, dayOf(new Date(now)));
    if (JSON.stringify(heard) === before) return;
    this.book.gifts = heard;
    this.book.save();
    this.onNews();
  }

  /** What lies in the snow of a run on this day. */
  lying(day: string, random: () => number = Math.random): Gift[] {
    return giftsFor(this.others, day, this.book.gifts.dug, random);
  }

  /** The player has gone through one. */
  dig(id: string): void {
    this.place.dig(id);
    this.book.gifts = withDug(this.book.gifts, id);
    this.book.later();
  }

  /** One a day. */
  open(now = new Date()): boolean {
    return this.book.gifts.buried !== dayOf(now);
  }

  /** The place wants to know who it is before it takes one. */
  asks(): boolean {
    return this.place.asks();
  }

  /** Only from something the player has pressed. */
  async bury(thing: string, place: number, now = new Date()): Promise<boolean> {
    if (!(await this.place.bury(thing, place))) return false;
    this.book.gifts = { ...this.book.gifts, buried: dayOf(now) };
    this.book.save();
    return true;
  }

  /** How often the own ones were dug out, as far as that is the news of today, and the points it brings on today's snow. */
  news(now = new Date()): ReturnType<typeof newsOf> {
    return newsOf(this.book.gifts, dayOf(now));
  }
}
