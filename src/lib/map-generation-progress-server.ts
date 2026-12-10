import { AsyncLocalStorage } from 'node:async_hooks';
import type { MapGenerationStage } from './map-generation-progress';

type Listener = (stage: MapGenerationStage) => void;
const scope = new AsyncLocalStorage<Listener>();

export function withMapGenerationProgress<T>(listener: Listener, run: () => T) {
  return scope.run(listener, run);
}

export function reportMapGenerationStage(stage: MapGenerationStage) {
  scope.getStore()?.(stage);
}
