/**
 * Shared deterministic computational resource budget mechanism.
 * Validates nonnegative safe-integer limits, charges before expensive work
 * or allocation, and distinguishes PROVEN / REFUTED / UNKNOWN proof outcomes.
 */

export type ProofOutcome = "PROVEN" | "REFUTED" | "UNKNOWN";

export type BudgetOutcome<T = void> =
  | { readonly ok: true; readonly value?: T }
  | {
      readonly ok: false;
      readonly category: string;
      readonly reason: string;
      readonly used: number;
      readonly limit: number;
    };

export class ResourceBudget {
  readonly scope: string;
  private readonly limits: Map<string, number>;
  private readonly used: Map<string, number>;
  private exhaustedCategory: string | null = null;
  private exhaustedReason: string | null = null;

  constructor(scope: string, limits: Readonly<Record<string, number>>) {
    this.scope = scope;
    this.limits = new Map();
    this.used = new Map();
    for (const [category, raw] of Object.entries(limits)) {
      if (typeof raw !== "number" || !Number.isSafeInteger(raw) || raw < 0) {
        throw new RangeError(
          `ResourceBudget(${scope}): limit '${category}' must be a nonnegative safe integer, got ${String(raw)}`
        );
      }
      this.limits.set(category, raw);
      this.used.set(category, 0);
    }
  }

  get isExhausted(): boolean {
    return this.exhaustedCategory !== null;
  }

  get reason(): string | null {
    return this.exhaustedReason;
  }

  getUsed(category: string): number {
    return this.used.get(category) ?? 0;
  }

  getLimit(category: string): number | undefined {
    return this.limits.get(category);
  }

  snapshot(): {
    readonly scope: string;
    readonly used: Readonly<Record<string, number>>;
    readonly limits: Readonly<Record<string, number>>;
    readonly exhausted: boolean;
  } {
    return {
      scope: this.scope,
      used: Object.fromEntries(this.used),
      limits: Object.fromEntries(this.limits),
      exhausted: this.exhaustedCategory !== null,
    };
  }

  /**
   * Charge `amount` against `category` BEFORE performing expensive work or allocation.
   */
  charge(category: string, amount = 1): BudgetOutcome {
    if (this.exhaustedCategory !== null) {
      return {
        ok: false,
        category: this.exhaustedCategory,
        reason: this.exhaustedReason!,
        used: this.getUsed(this.exhaustedCategory),
        limit: this.limits.get(this.exhaustedCategory) ?? 0,
      };
    }
    const limit = this.limits.get(category);
    if (limit === undefined) {
      throw new RangeError(`ResourceBudget(${this.scope}): unknown category '${category}'`);
    }
    if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount < 0) {
      const reason = `${this.scope}: invalid charge amount ${String(amount)} for '${category}'`;
      this.exhaustedCategory = category;
      this.exhaustedReason = reason;
      return { ok: false, category, reason, used: this.getUsed(category), limit };
    }
    const current = this.used.get(category) ?? 0;
    const next = current + amount;
    if (!Number.isSafeInteger(next) || next > limit) {
      const reason = `${this.scope}: '${category}' (${next}) exceeded limit (${limit})`;
      this.exhaustedCategory = category;
      this.exhaustedReason = reason;
      this.used.set(category, Number.isSafeInteger(next) ? next : Number.MAX_SAFE_INTEGER);
      return { ok: false, category, reason, used: next, limit };
    }
    this.used.set(category, next);
    return { ok: true };
  }
}
