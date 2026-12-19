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
  onPartial?: PartialListener
) {
  return scope.run({ onStage: listener, onEvent, onPartial }, run);
}

export function reportMapGenerationStage(stage: MapGenerationStage) {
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
