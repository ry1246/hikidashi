export interface DependencyProbe {
  ping(options?: { signal?: AbortSignal }): Promise<void>;
}
