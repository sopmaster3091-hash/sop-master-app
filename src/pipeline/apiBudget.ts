// Hạn mức lượt gọi API-Football trong ngày (Free = 100). Dùng chung cho GĐ2, GĐ3, GĐ4b.
import type { OddsProvider } from "../providers/types.ts";
import type { Repo } from "../repo.ts";

export class ApiBudget {
  private provider: OddsProvider; private usedBefore: number; private limit: number; private reserve: number;
  private constructor(provider: OddsProvider, usedBefore: number, limit: number, reserve: number) {
    this.provider = provider; this.usedBefore = usedBefore; this.limit = limit; this.reserve = reserve;
  }
  static async create(repo: Repo, provider: OddsProvider, now: Date, limit = 100, reserve = 10): Promise<ApiBudget> {
    return new ApiBudget(provider, await repo.usageToday(provider.name, now.toISOString().slice(0, 10)), limit, reserve);
  }
  /** Số lượt còn được phép dùng, chừa lại `reserve` cho GĐ1/GĐ4a. */
  left(): number {
    const q = this.provider.quota();
    const bySelf = this.limit - this.reserve - this.usedBefore - q.used;
    return q.remaining === null ? bySelf : Math.min(bySelf, q.remaining - this.reserve);
  }
}
