import type { DependencyProbe } from "./dependency-probe.js";

export type ComponentName = "postgresql" | "qdrant" | "ollama";

export type ComponentStatus = { status: "healthy" | "unhealthy" };

export type HealthReport = {
  status: "healthy" | "unhealthy";
  components: Record<ComponentName, ComponentStatus>;
};

export type HealthServiceOptions = {
  probes: Record<ComponentName, DependencyProbe>;
  timeoutMs: number;
};

export class HealthService {
  constructor(private readonly options: HealthServiceOptions) {}

  async check(): Promise<HealthReport> {
    const names = Object.keys(this.options.probes) as ComponentName[];
    const entries = await Promise.all(
      names.map(async (name) => [name, await this.run(this.options.probes[name])] as const),
    );
    const components = Object.fromEntries(entries) as Record<ComponentName, ComponentStatus>;
    const healthy = names.every((name) => components[name].status === "healthy");
    return { status: healthy ? "healthy" : "unhealthy", components };
  }

  private async run(probe: DependencyProbe): Promise<ComponentStatus> {
    const signal = AbortSignal.timeout(this.options.timeoutMs);
    const timedOut = new Promise<never>((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
    try {
      await Promise.race([probe.ping({ signal }), timedOut]);
      return { status: "healthy" };
    } catch {
      return { status: "unhealthy" };
    }
  }
}