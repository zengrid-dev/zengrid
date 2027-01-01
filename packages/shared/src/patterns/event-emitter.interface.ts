/**
 * Type-safe event emitter interface
 *
 * Provides a strongly-typed pub/sub contract for events.
 * Supports both synchronous and asynchronous event handlers.
 */
export interface IEventEmitter<TEvents extends Record<string, any> = Record<string, any>> {
  on<K extends keyof TEvents>(event: K, handler: (data: TEvents[K]) => void): () => void;
  once<K extends keyof TEvents>(event: K, handler: (data: TEvents[K]) => void): () => void;
  off<K extends keyof TEvents>(event: K, handler: (data: TEvents[K]) => void): void;
  emit<K extends keyof TEvents>(event: K, data: TEvents[K]): void;
  removeAllListeners<K extends keyof TEvents>(event?: K): void;
  listenerCount<K extends keyof TEvents>(event: K): number;
  eventNames(): Array<keyof TEvents>;
  setMaxListeners(n: number): void;
  getMaxListeners(): number;
}
