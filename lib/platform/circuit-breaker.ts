/**
 * Phase 4 Task P4.5: 供应商熔断器
 * 当错误率超过阈值时打开熔断，阻止请求到达供应商，避免级联故障。
 */
export type CircuitState = "closed" | "open" | "half_open";

export type CircuitConfig = {
  failureThreshold: number; // 连续失败次数阈值
  resetTimeoutMs: number; // 熔断后等待时间
  halfOpenMaxCalls: number; // 半开状态最多试探请求数
};

export const DEFAULT_CIRCUIT_CONFIG: CircuitConfig = {
  failureThreshold: 5,
  resetTimeoutMs: 60_000,
  halfOpenMaxCalls: 3,
};

export class CircuitBreaker {
  private state: CircuitState = "closed";
  private failureCount = 0;
  private lastFailureAt = 0;
  private halfOpenCalls = 0;

  constructor(
    private readonly name: string,
    private readonly config: CircuitConfig = DEFAULT_CIRCUIT_CONFIG
  ) {}

  /** 检查是否允许请求通过 */
  canExecute(): boolean {
    const now = Date.now();
    if (this.state === "closed") return true;
    if (this.state === "open") {
      if (now - this.lastFailureAt >= this.config.resetTimeoutMs) {
        this.state = "half_open";
        this.halfOpenCalls = 1;
        return true;
      }
      return false;
    }
    // half_open
    if (this.halfOpenCalls < this.config.halfOpenMaxCalls) {
      this.halfOpenCalls++;
      return true;
    }
    return false;
  }

  /** 记录成功 */
  recordSuccess(): void {
    if (this.state === "half_open") {
      this.state = "closed";
      this.failureCount = 0;
      this.halfOpenCalls = 0;
    } else if (this.state === "closed") {
      this.failureCount = 0;
    }
  }

  /** 记录失败 */
  recordFailure(): void {
    this.failureCount++;
    this.lastFailureAt = Date.now();
    if (this.state === "half_open") {
      this.state = "open";
    } else if (this.failureCount >= this.config.failureThreshold) {
      this.state = "open";
    }
  }

  getState(): CircuitState {
    return this.state;
  }

  getMetrics() {
    return {
      name: this.name,
      state: this.state,
      failureCount: this.failureCount,
      lastFailureAt: this.lastFailureAt || null,
    };
  }
}
