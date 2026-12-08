import NightBackground from "./NightBackground";

/** Another recap of the same VTuber, for the list under 「也可以看看」. */
export interface OtherRecap { label: string; href: string }

const LINK = "flex min-h-12 items-center justify-center rounded-[28px] px-6 text-[15px] font-semibold";

/**
 * The page of a recap that is not there (UI §5.1). It says the same thing whatever the reason is, so that nobody can read from
 * it why: the VTuber may have asked to be left out. All it adds is the VTuber's other recaps, which are published, and the way
 * to the list of all of them. These are plain links, and so each one loads a page of its own, as every link into a recap must
 * (plan decision 14).
 */
export default function RecapNotFound({ others }: { others: OtherRecap[] }) {
  return (
    <NightBackground className="fixed inset-0 overflow-y-auto">
      <main className="relative mx-auto flex min-h-full w-full max-w-[440px] flex-col items-center justify-center gap-8 px-5 py-12 text-center">
        <h1 className="text-[28px] leading-tight font-black text-[#F8FAFC]">找不到這份回顧</h1>
        {others.length > 0 && (
          <div className="w-full">
            <h2 className="text-[13px] font-semibold text-[#A5B4CB]">也可以看看</h2>
            <ul className="mt-3 flex flex-col gap-3">
              {others.map(({ label, href }) => (
                <li key={href}>
                  <a href={href} className={`${LINK} border border-[rgba(255,255,255,0.18)] bg-[rgba(255,255,255,0.10)] text-[#F8FAFC]`}>
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
        <a href="/recap" className={`${LINK} bg-[#DB2777] text-white shadow-[0_10px_30px_rgba(219,39,119,0.45)]`}>
          看所有直播回顧
        </a>
      </main>
    </NightBackground>
  );
}
