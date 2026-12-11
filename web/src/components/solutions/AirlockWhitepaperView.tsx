"use client";

/**
 * Full 9-section interactive edition of "The Architecture of Privileged Access"
 * hosted directly inside One_PAM on the unified Obsidian Sovereign Precision theme.
 */
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArchitectureStack } from "@/components/airlock/ArchitectureStack";
import {
  ReferenceList,
  ReferenceProvider,
  WithCites,
  useReferenceDrawer,
} from "@/components/airlock/Cite";
import { CostTrajectory } from "@/components/airlock/CostTrajectory";
import { CveWall } from "@/components/airlock/CveWall";
import { IdiotIndexDial } from "@/components/airlock/IdiotIndexDial";
import { ProtocolMatrix } from "@/components/airlock/ProtocolMatrix";
import { RenewalCheck } from "@/components/airlock/RenewalCheck";
import { ResilienceRadar } from "@/components/airlock/ResilienceRadar";
import { ScenarioChooser } from "@/components/airlock/ScenarioChooser";
import { SoftExitSim } from "@/components/airlock/SoftExitSim";
import { TcoRace } from "@/components/airlock/TcoRace";
import { WhitepaperDownload, WP_NEUTRAL, WP_WITH } from "@/components/airlock/WhitepaperDownload";
import {
  BestFit,
  CapabilityTable,
  CostTable,
  LeadershipTabs,
  MeasureTable,
  Meters,
  Playbook,
} from "@/components/airlock/paper/PaperParts";
import { WhitepaperToc } from "@/components/airlock/paper/WhitepaperToc";
import { EYEBROW, H2 } from "@/components/airlock/sectionType";
import { BTN_PRI, BTN_SEC, FIG_LABEL } from "@/components/airlock/ui";
import { AirlockCommercialFooter } from "@/components/solutions/AirlockCommercialChrome";
import { CommercialTopNav } from "@/components/solutions/CommercialTopNav";
import { useLanguage } from "@/context/LanguageContext";
import { fill } from "@/lib/airlock/format";
import { PAPER_TEXT } from "@/lib/airlock/paperText";
import { AIRLOCK_CODE, PAPER, PLATFORMS, REFERENCES } from "@/lib/airlock/whitepaper";

const ARTICLE = "al-wp-article";
const BODY = "font-sans text-[16px] leading-[1.78] text-[#D4D8E0] sm:text-[17px]";
const H3 = "mt-10 font-display text-lg font-bold tracking-[-0.02em] text-[#F4F5F7] sm:text-xl";
const FIG = "my-8";

function P({ text }: { text: string }) {
  return (
    <p lang="en" className={`${BODY} mt-5`}>
      <WithCites text={text} />
    </p>
  );
}

function H3c({ k }: { k: string }) {
  const { t, lang } = useLanguage();
  return (
    <h3 lang={lang} className={H3}>
      <WithCites text={t(k)} />
    </h3>
  );
}

function Section({ n, children }: { n: number; children: React.ReactNode }) {
  const { t, lang } = useLanguage();
  return (
    <section
      id={`s${n}`}
      aria-labelledby={`s${n}-h`}
      className="scroll-mt-28 border-b border-white/[0.08] py-14 first:pt-6 last:border-b-0"
    >
      <span className={EYEBROW}>
        {fill(t("al_w_section"), { n })} · {t(`al_w_sn_${n}`)}
      </span>
      <h2 id={`s${n}-h`} lang={lang} className={`mt-3 ${H2} hyphens-auto`}>
        {t(`al_w_h_${n}`)}
      </h2>
      {children}
    </section>
  );
}

function RefsButton() {
  const { t } = useLanguage();
  const drawer = useReferenceDrawer();
  return drawer ? (
    <button type="button" className={BTN_SEC} onClick={() => drawer.open(0)}>
      {fill(t("al_refs_open"), { first: 1, last: Object.keys(REFERENCES).length })}
    </button>
  ) : (
    <a className={BTN_SEC} href="#s9-refs">
      {fill(t("al_refs_open"), { first: 1, last: Object.keys(REFERENCES).length })}
    </a>
  );
}

function usePrintOpensDetails(rootId: string) {
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const before = () => {
      const root = document.getElementById(rootId);
      opened = root ? [...root.querySelectorAll<HTMLDetailsElement>("details:not([open])")] : [];
      opened.forEach((d) => {
        d.open = true;
      });
    };
    const after = () => {
      opened.forEach((d) => {
        d.open = false;
      });
      opened = [];
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, [rootId]);
}

function MobileBar() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const art = document.getElementById(ARTICLE);
    if (!art) return;
    const read = () => {
      const r = art.getBoundingClientRect();
      setOn(r.top < 0 && r.bottom > window.innerHeight);
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, []);
  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-40 transition-transform duration-300 motion-reduce:transition-none lg:hidden print:hidden ${
        on ? "translate-y-0" : "translate-y-full"
      }`}
      aria-hidden={!on}
      inert={!on}
      data-testid="al-wp-bar"
    >
      <WhitepaperDownload variant="bar" />
    </div>
  );
}

function Banner() {
  const { t } = useLanguage();
  const [pre, post] = PAPER.title.split(": ");
  const meta: [string, string][] = [
    ["al_w_m_author", PAPER.author],
    ["al_w_m_published", t("al_w_published_v")],
    ["al_w_m_platforms", PLATFORMS.map((p) => p.name).join(", ")],
    ["al_w_m_evidence", PAPER.evidence],
  ];
  return (
    <section className="border-b border-white/[0.08] bg-[#07080A] pb-14 pt-12">
      <div className="mx-auto max-w-7xl px-6">
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-[#F06418]">
          {t("al_w_eyebrow")}
        </p>
        <h1 className="mt-3 max-w-5xl font-display text-4xl font-bold leading-[1.06] tracking-[-0.03em] text-[#F4F5F7] sm:text-5xl lg:text-6xl">
          {pre}: <span className="not-italic text-[#F06418]">{post}</span>
        </h1>
        <p className="mt-4 max-w-3xl text-base leading-relaxed text-[#A1A7B3] sm:text-lg">
          {t("al_w_ed1")}{" "}
          {fill(t("al_w_ed2"), { tag: AIRLOCK_CODE.v22.tag, commit: AIRLOCK_CODE.v22.commit })}{" "}
          {t("al_w_ed3")}
        </p>

        <dl className="mt-8 grid gap-x-8 gap-y-4 border-t border-white/[0.08] pt-6 sm:grid-cols-2 lg:grid-cols-4">
          {meta.map(([k, v]) => (
            <div key={k}>
              <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#F06418]">
                {t(k)}
              </dt>
              <dd className="mt-1 text-[14px] leading-snug text-[#D4D8E0]">{v}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-7 flex flex-wrap gap-2.5 print:hidden">
          <a className={BTN_PRI} href={`/downloads/${WP_WITH.file}`} download>
            {t("al_dl_with")}
          </a>
          <a className={BTN_SEC} href={`/downloads/${WP_NEUTRAL.file}`} download>
            {t("al_dl_neutral")}
          </a>
          <RefsButton />
        </div>
        <p className="mt-3 text-[13px] text-[#737A87]">{t("al_w_lang_note")}</p>
      </div>
    </section>
  );
}

function Article() {
  const { t } = useLanguage();
  const x = PAPER_TEXT;
  usePrintOpensDetails(ARTICLE);
  return (
    <article id={ARTICLE} className="min-w-0">
      <div className="mb-4 xl:hidden print:hidden">
        <WhitepaperDownload variant="panel" />
      </div>
      <Section n={1}>
        <P text={x.s1.p1} />
        <P text={x.s1.p2} />
        <P text={x.s1.p3} />
        <blockquote
          lang="en"
          className="my-8 border-l-[3px] border-[#F06418] pl-5 font-display text-xl font-semibold not-italic leading-relaxed text-[#F4F5F7] sm:text-2xl"
        >
          &ldquo;{x.s1.quote}&rdquo; <WithCites text="[2]" />
        </blockquote>
        <div className={FIG}>
          <TcoRace fig={t("al_w_fig1")} />
        </div>
        <H3c k="al_w_h1_read" />
        <P text={x.s1.p4} />
        <div className={FIG}>
          <IdiotIndexDial fig={t("al_w_fig_cii")} />
        </div>
      </Section>
      <Section n={2}>
        <P text={x.s2.p1} />
        <div className={FIG}>
          <ArchitectureStack fig={t("al_w_fig2")} />
        </div>
        <H3c k="al_w_h2_a" />
        <P text={x.s2.p2} />
        <H3c k="al_w_h2_b" />
        <P text={x.s2.p3} />
      </Section>
      <Section n={3}>
        <P text={x.s3.p1} />
        <H3c k="al_w_h3_meters" />
        <div className="mt-5">
          <Meters />
        </div>
        <div className={FIG}>
          <TcoRace fig={t("al_w_fig3")} layers />
        </div>
        <H3c k="al_w_h3_a" />
        <P text={x.s3.p2} />
      </Section>
      <Section n={4}>
        <P text={x.s4.p1} />
        <div className={FIG}>
          <CostTrajectory fig={t("al_w_fig4")} />
        </div>
        <H3c k="al_w_h4_t2" />
        <div className="mt-5">
          <CostTable />
        </div>
        <H3c k="al_w_h4_b" />
        <P text={x.s4.p2} />
      </Section>
      <Section n={5}>
        <P text={x.s5.p1} />
        <div className={FIG}>
          <CveWall fig={t("al_w_t3")} />
        </div>
        <H3c k="al_w_h5_a" />
        <P text={x.s5.p2} />
        <div className={FIG}>
          <SoftExitSim fig={t("al_w_fig5")} />
        </div>
        <H3c k="al_w_h5_b" />
        <P text={x.s5.p3} />
      </Section>
      <Section n={6}>
        <P text={x.s6.p1} />
        <div className={FIG}>
          <ProtocolMatrix fig={t("al_w_t4")} />
        </div>
        <div className={FIG}>
          <ResilienceRadar fig={t("al_w_fig6")} />
        </div>
      </Section>
      <Section n={7}>
        <P text={x.s7.p1} />
        <div className={FIG}>
          <ScenarioChooser open="D" fig={t("al_w_fig7")} />
        </div>
        <H3c k="al_w_h7_t5" />
        <div className="mt-5">
          <CapabilityTable />
        </div>
      </Section>
      <Section n={8}>
        <P text={x.s8.p1} />
        <div className={FIG}>
          <LeadershipTabs />
        </div>
        <H3c k="al_w_h8_q" />
        <p className="mt-3 text-[15px] leading-relaxed text-[#A1A7B3]">{t("al_w_h8_q_lead")}</p>
        <div className="mt-5">
          <RenewalCheck />
        </div>
        <H3c k="al_w_h8_fit" />
        <div className="mt-5">
          <BestFit />
        </div>
      </Section>
      <Section n={9}>
        <P text={x.s9.p1} />
        <H3c k="al_w_h9_play" />
        <div className="mt-5">
          <Playbook />
        </div>
        <H3c k="al_w_h9_m" />
        <P text={x.s9.p2} />
        <div className="mt-8 rounded-2xl border border-[#F06418]/45 bg-[#11141A] p-4 sm:p-6">
          <span className={FIG_LABEL}>
            {fill(t("al_w_h9_measure"), {
              tag: AIRLOCK_CODE.v22.tag,
              commit: AIRLOCK_CODE.v22.commit,
            })}
          </span>
          <div className="mt-4">
            <MeasureTable />
          </div>
        </div>
        <h3 id="s9-refs" className={`${H3} scroll-mt-28`}>
          {t("al_w_h9_refs")}
        </h3>
        <div lang="en" className="mt-4">
          <ReferenceList />
        </div>
        <div className="mt-8 flex flex-wrap gap-2.5 print:hidden">
          <Link className={BTN_PRI} href="/solutions/electric-coop#pilot-section">
            {t("close_book_cta")}
          </Link>
          <a className={BTN_SEC} href={`/downloads/${WP_WITH.file}`} download>
            {t("al_dl_with")}
          </a>
          <a className={BTN_SEC} href={`/downloads/${WP_NEUTRAL.file}`} download>
            {t("al_dl_neutral")}
          </a>
        </div>
        <p className="mt-3 text-[13px] text-[#737A87] print:hidden">{t("al_w_free")}</p>
      </Section>
    </article>
  );
}

export function AirlockWhitepaperView() {
  return (
    <div className="min-h-screen bg-[#07080A] text-[#F4F5F7]">
      <ReferenceProvider>
        <CommercialTopNav activePath="/whitepaper" />
        <Banner />
        <main className="border-b border-white/[0.08] bg-[#0C0E12]">
          <div className="mx-auto max-w-7xl px-6 print:max-w-none">
            <WhitepaperToc articleId={ARTICLE} variant="strip" />
            <div className="grid gap-10 py-10 lg:grid-cols-[190px_minmax(0,1fr)] xl:grid-cols-[180px_minmax(0,1fr)_250px] xl:gap-8 print:block">
              <WhitepaperToc articleId={ARTICLE} variant="column" />
              <Article />
              <aside className="sticky top-24 hidden self-start xl:block print:hidden">
                <WhitepaperDownload variant="card" />
              </aside>
            </div>
          </div>
        </main>
        <MobileBar />
        <AirlockCommercialFooter />
      </ReferenceProvider>
    </div>
  );
}
