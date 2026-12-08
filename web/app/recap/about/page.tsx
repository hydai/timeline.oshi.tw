import type { ReactNode } from "react";
import type { Metadata } from "next";
import RecapRules from "@/app/components/recap/RecapRules";
import { readRecapBuildData } from "@/lib/recap/build-data";
import { genericRecapMetadata } from "@/lib/recap/metadata";

// The page carries nobody's numbers, so its link preview is the generic image of the newest published year (UI §8).
export function generateMetadata(): Metadata {
  return genericRecapMetadata("直播回顧的統計方式｜timeline.oshi.tw", "/recap/about", readRecapBuildData(), Date.now());
}

const DISCORD = "https://oshi.tw/discord";

const TEXT = "mt-3 text-[15px] leading-relaxed text-text-primary";
const LIST = "mt-3 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-text-primary";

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
 * How the recap counts (UI §9.4), in the site's own look and not the night. The copy is Appendix A of the frontend plan. 型態 and 成就 hold
 * the numbers that can change, which the newest published period's rules give. RecapRules starts from the periods the build knew, so those
 * are in the exported page too, and a link to #badges lands on a list and not on bars; it asks the data host after mount.
 */
export default function RecapAboutPage() {
  // Each period goes down without its channel lists, which are most of the index and which nothing here reads.
  const builtPeriods = readRecapBuildData().index.periods.map(({ id, kind, from, to, rules }) => ({ id, kind, from, to, rules }));
  return (
    <main className="glass mx-auto my-12 w-[calc(100%-2rem)] max-w-xl rounded-3xl p-6 sm:p-8">
      <h1 className="text-xl font-bold text-text-primary">直播回顧的統計方式</h1>

      <Section id="what" title="這是什麼">
        <p className={TEXT}>
          你推這一年播了多久、最常幾點開台、最長連續開了幾天，都是從 timeline.oshi.tw 收錄到的直播算出來的。數字是 timeline.oshi.tw 自己算的，不是 YouTube 或 Twitch 官方的統計。
        </p>
      </Section>

      <Section id="coverage" title="算了哪些直播">
        <p className={TEXT}>每份回顧的封面都會寫出算了哪些直播：</p>
        <ul className={LIST}>
          <li>「YouTube 全年 · Twitch 10/1 起」：Twitch 從同意收錄的那天開始算，之前的 Twitch 直播不在裡面。</li>
          <li>「僅 YouTube · Twitch 未收錄」：有 Twitch 帳號，但還沒有同意收錄，只算 YouTube。</li>
          <li>「YouTube 全年」：只在 YouTube 開台。</li>
        </ul>
        <p className={TEXT}>年中才開始收錄的，會寫出從哪一天開始算，例如「3/2 起」。</p>
      </Section>

      <Section id="numbers" title="每個數字怎麼算">
        <ul className={LIST}>
          <li>場：同一位 VTuber 時間重疊的直播算一場，例如 YouTube 和 Twitch 同時開。前後接著開、但沒有重疊的，算兩場。</li>
          <li>時數：每場從開始到結束的時間加起來，只寫到整數小時。Twitch 的結束時間是估計的。</li>
          <li>開台的日子：照開台時的台北日期算。一場直播的時數全部算在開台那天，所以一天可能超過 24 小時。</li>
          <li>連續開台：只算這段期間裡連著開台的日子，不接上期間前後的日子。</li>
          <li>最常幾點開台：把每場的開始時間對到最接近的整點或半點，看哪個時間最多。</li>
          <li>最晚收播：只看中午 12 點到隔天清晨 5 點之間開的直播，早上才開的不算熬夜。</li>
          <li>不算進來的：30 分鐘以內的作品首播（cover、MV 這類）、10 分鐘以內的紀錄、長度超過 24 小時的異常紀錄，還有已經下架的影片。</li>
        </ul>
      </Section>

      <RecapRules builtPeriods={builtPeriods} />

      <Section id="sources" title="資料從哪裡來">
        <p className={TEXT}>
          直播紀錄是 timeline.oshi.tw 從 YouTube 和 Twitch 的公開資料收錄的，Twitch 只收同意收錄的頻道。出道日和回顧裡用的名字來自 TaiwanVtuberData（透過 twvtuber）。
        </p>
      </Section>

      <Section id="report" title="數字不對怎麼辦">
        <p className={TEXT}>
          到 Discord 群組 <DiscordLink /> 告訴我們是哪位 VTuber、哪張卡、哪裡不對，我們查過之後會重算。
        </p>
      </Section>

      <Section id="opt-out" title="不想出現在回顧裡">
        <p className={TEXT}>
          請本人私訊 Discord 群組 <DiscordLink /> 的管理員，不要貼在公開頻道。我們向你的官方帳號確認之後，就會拿掉你的回顧。
        </p>
      </Section>
    </main>
  );
}
