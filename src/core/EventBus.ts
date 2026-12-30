import type { EventSink, GameEventMap, GameEventName } from './types';

type Handler<K extends GameEventName> = (payload: GameEventMap[K]) => void;

/** Typed, synchronous event bus. Handlers may unsubscribe while an event is being delivered. */
export class EventBus implements EventSink {
  private readonly handlers = new Map<GameEventName, Set<Handler<GameEventName>>>();
  private readonly taps = new Set<<K extends GameEventName>(name: K, payload: GameEventMap[K]) => void>();

  on<K extends GameEventName>(name: K, handler: Handler<K>): () => void {
    let set = this.handlers.get(name);
    if (!set) this.handlers.set(name, (set = new Set()));
    set.add(handler as unknown as Handler<GameEventName>);
    return () => set.delete(handler as unknown as Handler<GameEventName>);
  }

  /** Receives every event, e.g. to forward them to audio, effects and the HUD. */
  tap(listener: <K extends GameEventName>(name: K, payload: GameEventMap[K]) => void): () => void {
    this.taps.add(listener);
    return () => this.taps.delete(listener);
  }

  emit<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    const set = this.handlers.get(name);
    if (set) for (const handler of [...set]) (handler as unknown as Handler<K>)(payload);
    for (const tap of this.taps) tap(name, payload);
  }
}
