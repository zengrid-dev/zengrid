/**
 * Thin re-export of the canonical EventEmitter from @zengrid/shared.
 * Preserves the historical EventListener type alias for utils consumers.
 */
export { EventEmitter } from '@zengrid/shared';
export type { IEventEmitter } from '@zengrid/shared';
export type EventListener<T = any> = (data: T) => void;
