import { AsyncLocalStorage } from 'node:async_hooks';
import type {
  MapGenerationLogEvent,
  MapGenerationPartial,
  MapGenerationStage,
} from './map-generation-progress';

type StageListener = (stage: MapGenerationStage) => void;
type EventListener = (event: MapGenerationLogEvent) => void;
type PartialListener = (partial: MapGenerationPartial) => void;
type Store = {
  signal?: AbortSignal;
  onStage: StageListener;
  onEvent?: EventListener;
  onPartial?: PartialListener;
};

const scope = new AsyncLocalStorage<Store>();
let seq = 0;

export function withMapGenerationProgress<T>(
  listener: StageListener,
  run: () => T,
  onEvent?: EventListener,
  onPartial?: PartialListener,
  signal?: AbortSignal
) {
  return scope.run({ onStage: listener, onEvent, onPartial, signal }, run);
}

/** Request-local cancellation; never take a signal from serialized client options. */
export function getMapGenerationSignal() {
  return scope.getStore()?.signal;
}

export function mapGenerationSignalWithTimeout(ms: number) {
  const timeout = AbortSignal.timeout(ms);
  const signal = getMapGenerationSignal();
  signal?.throwIfAborted();
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

export function reportMapGenerationStage(stage: MapGenerationStage) {
  getMapGenerationSignal()?.throwIfAborted();
  scope.getStore()?.onStage(stage);
}

export function reportMapGenerationEvent(
  event: Omit<MapGenerationLogEvent, 'id' | 'timestamp'>
) {
  const store = scope.getStore();
  if (!store?.onEvent) return;
  store.onEvent({
    ...event,
    id: `evt-${Date.now()}-${++seq}`,
    timestamp: Date.now(),
  });
}

export function hasMapGenerationPartialListener(): boolean {
  return Boolean(scope.getStore()?.onPartial);
}

export function reportMapGenerationPartial(partial: MapGenerationPartial) {
  scope.getStore()?.onPartial?.(partial);
}
