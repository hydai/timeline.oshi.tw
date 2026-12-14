import type { ReactNode } from "react";
import type { Metadata } from "next";
import { NoBreakUnits } from "@/app/components/recap/NoBreakUnits";
import RecapRules from "@/app/components/recap/RecapRules";
import { readRecapBuildData } from "@/lib/recap/build-data";
import { isPartialYear, monthDay } from "@/lib/recap/format";
import { genericRecapMetadata } from "@/lib/recap/metadata";
import type { Period } from "@/lib/recap/types";
import { MONTH_TITLES } from "@/lib/recap/views/title";

// The page carries nobody's numbers, so its link preview is the generic image of the newest published year (UI §8).
export function generateMetadata(): Metadata {
  return genericRecapMetadata("直播回顧的統計方式｜timeline.oshi.tw", "/recap/about", readRecapBuildData(), Date.now());
}

const DISCORD = "https://oshi.tw/discord";

// Every paragraph and every list of this page sets the same type and balances its lines (spec §12), so that none of them ends on one or two
// characters, and holds a number to its unit (NoBreakUnits). A list hands `text-wrap` down to its items. RecapRules, which draws 型態 and 成就,
// does the same, but for the first line of 型態: it runs past the six lines that Chromium balances, and is `text-pretty`.
const BALANCED = "mt-3 text-[15px] leading-relaxed text-balance text-text-primary";
const LIST = `${BALANCED} space-y-2`;
const BULLETED = `${LIST} list-disc pl-5`;
const ORDERED = `${LIST} list-decimal pl-7`;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mt-8">
      <h2 id={`${id}-title`} className="text-base font-bold text-text-primary">{title}</h2>
      {children}
    </section>
  );
}

/** The Discord group's address as a plain link, with the address for its words, and a hit area of 44 px (UI §13). */
function DiscordLink() {
  return (
    <a
      href={DISCORD}
      className="-my-3 inline-block py-3 font-semibold text-[var(--text-accent-pink)] underline underline-offset-4 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent-pink"
    >
      {DISCORD}
    </a>
  );
}

/**
 * What the page says of a year that is published early, counted only to the day its `to` gives (`isPartialYear`): that the rest is counted when
 * the whole year replaces it in January. A cutoff is the last day of a month and never 12/31, so December is always among the months that are
 * left, and they run from the month after the cutoff's: 「12 月」 for a cutoff in November, 「11 到 12 月」 for one in October.
 */
function earlyYearSentence({ id, to }: Pick<Period, "id" | "to">): string {
  const year = Number(id.slice(0, 4));
  const cutoffMonth = Number(to.slice(5, 7));
  const months = cutoffMonth === 11 ? "12 月" : `${cutoffMonth + 1} 到 12 月`;
  return `${year} 年度回顧先算到 ${monthDay(to)}，${months}的直播會在 ${year + 1} 年 1 月換成整年版時一起算進去。`;
}

/**
 * How the recap counts (UI §9.4), in the site's own look and not the night. The copy is Appendix A of the frontend plan. 型態 and 成就 hold
 * the numbers that can change, which the newest published period's rules give. RecapRules starts from the periods the build knew, so those
 * are in the exported page too, and a link to #badges lands on a list and not on bars; it asks the data host after mount. 稱號 (spec §9.3) is
 * the list the collector's card picks its title from, `MONTH_TITLES`, so the page and the card cannot disagree about what earns one; it needs
 * no data, and nor does the sentence about the colours (spec §5.4). The sentence about a year published early is read from the periods the build
 * knew as well, so the build of the whole year, which has no such year, leaves it out.
 */
export default function RecapAboutPage() {
  // Each period goes down without its channel lists, which are most of the index and which nothing here reads.
  const builtPeriods = readRecapBuildData().index.periods.map(({ id, kind, from, to, rules }) => ({ id, kind, from, to, rules }));
  const earlyYears = builtPeriods.filter(isPartialYear);
  return (
    <main className="glass mx-auto my-12 w-[calc(100%-2rem)] max-w-xl rounded-3xl p-6 sm:p-8">
      <h1 className="text-xl font-bold text-text-primary">直播回顧的統計方式</h1>

      <Section id="what" title="這是什麼">
        <p className={BALANCED}>
          <NoBreakUnits text="你推這一年播了多久、最常幾點開台、最長連續開了幾天，都是從 timeline.oshi.tw 收錄到的直播算出來的。數字是 timeline.oshi.tw 自己算的，不是 YouTube 或 Twitch 官方的統計。" />
        </p>
      </Section>

      <Section id="coverage" title="算了哪些直播">
        <p className={BALANCED}>每份回顧的封面都會寫出算了哪些直播：</p>
        <ul className={BULLETED}>
          <li>
            <NoBreakUnits text="「YouTube 全年 · Twitch 10/1 起」：Twitch 從同意收錄的那天開始算，之前的 Twitch 直播不在裡面。" />
          </li>
          <li>
            <NoBreakUnits text="「僅 YouTube · Twitch 未收錄」：有 Twitch 帳號，但還沒有同意收錄，只算 YouTube。" />
          </li>
          <li>「YouTube 全年」：只在 YouTube 開台。</li>
        </ul>
        <p className={BALANCED}>
          <NoBreakUnits text="年中才開始收錄的，會寫出從哪一天開始算，例如「3/2 起」。" />
        </p>
        {earlyYears.map((period) => (
          <p key={period.id} className={BALANCED}>
            <NoBreakUnits text={earlyYearSentence(period)} />
          </p>
        ))}
      </Section>

      <Section id="numbers" title="每個數字怎麼算">
        <ul className={BULLETED}>
          <li>
            <NoBreakUnits text="場：同一位 VTuber 時間重疊的直播算一場，例如 YouTube 和 Twitch 同時開。前後接著開、但沒有重疊的，算兩場。" />
          </li>
          <li>
            <NoBreakUnits text="時數：每場從開始到結束的時間加起來，寫到整數小時；不到 1 小時，或整數會比最長一場還少的時候，才寫到小數一位。Twitch 的結束時間是估計的。" />
          </li>
          <li>
            <NoBreakUnits text="開台的日子：照開台時的台北日期算。一場直播的時數全部算在開台那天，所以一天可能超過 24 小時。" />
          </li>
          <li>連續開台：只算這段期間裡連著開台的日子，不接上期間前後的日子。</li>
          <li>最常幾點開台：把每場的開始時間對到最接近的整點或半點，看哪個時間最多。</li>
          <li>
            <NoBreakUnits text="最晚收播：只看中午 12 點到隔天清晨 5 點之間開的直播，早上才開的不算熬夜。" />
          </li>
          <li>
            <NoBreakUnits text="不算進來的：30 分鐘以內的作品首播（cover、MV 這類）、10 分鐘以內的紀錄、長度超過 24 小時的異常紀錄，還有已經下架的影片。" />
          </li>
        </ul>
      </Section>

      <RecapRules builtPeriods={builtPeriods} />

      <Section id="titles" title="稱號">
        <p className={BALANCED}>
          <NoBreakUnits text="回顧的最後一張收藏卡上會放一個稱號。只看這位 VTuber 自己這個月的資料，門檻都是固定的數字，不跟別人比。由上往下對，第一個符合的就是稱號：" />
        </p>
        <ol className={ORDERED}>
          {MONTH_TITLES.map(({ name, when }) => <li key={name}><NoBreakUnits text={`${name}：${when}`} /></li>)}
        </ol>
        {/* The 5 is the Worker's RECAP_RULES.cards.month.records (worker/src/recap/config.ts): a month of fewer sessions has no records
            block, so no sign-off for these titles to read. The web has no constant for it. */}
        <p className={BALANCED}>
          <NoBreakUnits text="準時下班、播到天亮和夜行性要看收台時間，只有開台 5 場以上的月份才拿得到。" />
        </p>
        <p className={BALANCED}>
          年回顧的稱號就是直播型態，例如「黃金時段 × 穩定」。沒有型態、但是當年出道的話，稱號是「初登場」。
        </p>
        <p className={BALANCED}>
          月回顧在月中才開始收錄、又不符合其他稱號時，不放稱號。年回顧沒有型態、也不是當年出道時，也不放稱號。
        </p>
      </Section>

      <Section id="sources" title="資料從哪裡來">
        <p className={BALANCED}>
          直播紀錄是 timeline.oshi.tw 從 YouTube 和 Twitch 的公開資料收錄的，Twitch 只收同意收錄的頻道。出道日和回顧裡用的名字來自 TaiwanVtuberData（透過 twvtuber）。
        </p>
      </Section>

      <Section id="report" title="數字不對怎麼辦">
        <p className={BALANCED}>
          到 Discord 群組 <DiscordLink /> 告訴我們是哪位 VTuber、哪張卡、哪裡不對，我們查過之後會重算。
        </p>
        <p className={BALANCED}>
          <NoBreakUnits text="卡片的顏色是從頭像取的。想換一個顏色，一樣到 Discord 群組跟我們說。" />
        </p>
      </Section>

      <Section id="opt-out" title="不想出現在回顧裡">
        <p className={BALANCED}>
          請本人私訊 Discord 群組 <DiscordLink /> 的管理員，不要貼在公開頻道。我們向你的官方帳號確認之後，就會拿掉你的回顧。
        </p>
      </Section>
    </main>
  );
}
