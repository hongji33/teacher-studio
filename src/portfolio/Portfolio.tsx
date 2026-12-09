import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, BookOpen, Search, Settings, X } from "lucide-react";
import { publicLoad } from "./api";
import { loadBundled, parseGuide, shotCandidates } from "./data";
import type { PortfolioApp, PortfolioData } from "./types";
import "./portfolio.css";

const ROOM_NOTES: Record<string, string> = {
  "미술 수업": "감상, 표현, 미술사를 교실에서 바로 해 볼 수 있게 만든 수업용 웹앱이에요.",
  "진로·학습": "진로 탐색과 교과 학습을 돕는 활동 도구예요.",
  "동아리·학급": "동아리와 학급에서 함께 쓰는 웹앱이에요.",
  "업무 도구": "연수, 교실 배정, 업무 정리처럼 학교 일을 덜어 주는 도구예요.",
  기타: "수업 밖에서 필요해서 만든 웹앱이에요.",
};

export function Shot({ app, eager = false }: { app: PortfolioApp; eager?: boolean }) {
  const sources = useMemo(() => shotCandidates(app), [app]);
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [sources]);
  if (index >= sources.length)
    return (
      <div className="pf-shot pf-shot-empty" aria-hidden="true">
        <span>{app.title}</span>
      </div>
    );
  return (
    <img
      className="pf-shot"
      src={sources[index]}
      alt={`${app.title} 첫 화면`}
      loading={eager ? "eager" : "lazy"}
      onError={() => setIndex((i) => i + 1)}
    />
  );
}

function GuideBody({ app }: { app: PortfolioApp }) {
  const g = parseGuide(app.guide);
  const empty = !g.steps.length && !g.entry && !g.tips.length;
  return (
    <>
      <span className="pf-mat pf-guide-shot"><Shot app={app} /></span>
      <p className="pf-guide-desc">{app.description}</p>
      {g.audience && <p className="pf-guide-for"><b>이럴 때 써요</b> {g.audience}</p>}
      {(g.entry || g.passwords) && (
        <dl className="pf-guide-teacher">
          {g.entry && (<><dt>들어가기</dt><dd>{g.entry}</dd></>)}
          {g.passwords && (<><dt>비밀번호</dt><dd>{g.passwords}<small>실제 번호는 관리 페이지의 선생님 메모에 있어요.</small></dd></>)}
        </dl>
      )}
      {g.steps.length > 0 && (
        <>
          <h3>이렇게 써요</h3>
          <ol className="pf-steps">{g.steps.map((line, i) => <li key={i}>{line}</li>)}</ol>
        </>
      )}
      {g.tips.map((tip, i) => <p key={i} className="pf-tip"><b>팁</b> {tip}</p>)}
      {empty && <p className="pf-guide-desc">아직 사용 안내가 없어요. 웹앱을 열어 둘러보세요.</p>}
    </>
  );
}

function roomId(category: string) {
  return "room-" + encodeURIComponent(category).replace(/%/g, "");
}

export default function Portfolio() {
  const [data, setData] = useState<PortfolioData | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [guideApp, setGuideApp] = useState<PortfolioApp | null>(null);

  useEffect(() => {
    if (!guideApp) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setGuideApp(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [guideApp]);

  useEffect(() => {
    document.title = "지연샘의 웹앱 갤러리";
    // Show the bundled list right away, then switch to the live list saved from the admin page.
    let live = false;
    loadBundled().then((d) => { if (!live) setData(d); }, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    publicLoad().then((d) => { if (d) { live = true; setData(d); setError(""); } }).catch(() => {});
  }, []);

  const apps = useMemo(() => (data?.apps || []).filter((a) => a.visible).sort((a, b) => a.order - b.order), [data]);
  const q = query.trim().toLowerCase();
  const matches = q ? apps.filter((a) => [a.title, a.description, a.category].join(" ").toLowerCase().includes(q)) : apps;
  const rooms = useMemo(() => {
    const names = [...(data?.categories || [])];
    for (const a of apps) if (!names.includes(a.category)) names.push(a.category);
    return names.map((name) => ({ name, apps: matches.filter((a) => a.category === name) })).filter((r) => r.apps.length);
  }, [data, apps, matches]);
  const featured = apps.slice(0, 5);

  function goRoom(name: string) {
    document.getElementById(roomId(name))?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="pf">
      <nav className="pf-nav" aria-label="전시실">
        <a className="pf-logo" href="#/">
          <b>지연샘의 웹앱 갤러리</b>
          <span>미술 교사가 직접 만든 수업·업무 웹앱</span>
        </a>
        <div className="pf-rooms">
          {rooms.map((r) => (
            <button key={r.name} onClick={() => goRoom(r.name)}>{r.name}</button>
          ))}
        </div>
        <div className="pf-nav-tools">
          <label className="pf-find">
            <Search size={16} aria-hidden="true" />
            <input id="pf-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="작품 찾기" aria-label="웹앱 검색" />
          </label>
          <a className="pf-admin-link" href="#/portfolio/admin" aria-label="관리" title="관리"><Settings size={17} /></a>
        </div>
      </nav>

      <header className="pf-hero">
        <div className="pf-hero-text">
          <h1>교실에서 태어난<br />웹앱 {apps.length || ""}점</h1>
          <p>미술 수업에서 쓰려고 하나씩 만든 웹앱을 전시실처럼 모았어요. 작품을 누르면 바로 열어 볼 수 있어요.</p>
          <div className="pf-hero-rooms">
            {rooms.map((r) => (
              <button key={r.name} onClick={() => goRoom(r.name)}>
                <span>{r.name}</span>
                <b>{r.apps.length}</b>
              </button>
            ))}
          </div>
        </div>
        <div className="pf-wall" aria-label="대표 작품">
          {featured.map((app, i) => (
            <a key={app.id} className={`pf-hang pf-hang-${i + 1}`} href={app.url} target="_blank" rel="noopener noreferrer">
              <span className="pf-mat"><Shot app={app} eager /></span>
              <span className="pf-plate">{app.title}</span>
            </a>
          ))}
        </div>
      </header>

      <main className="pf-main">
        {error && <p className="pf-status" role="alert">목록을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요. ({error})</p>}
        {!data && !error && <p className="pf-status">작품을 거는 중…</p>}
        {data && q && !matches.length && <p className="pf-status">'{query}'에 맞는 웹앱이 없어요.</p>}

        {rooms.map((room) => (
          <section key={room.name} id={roomId(room.name)} className="pf-room">
            <div className="pf-room-head">
              <h2>{room.name}</h2>
              <p>{ROOM_NOTES[room.name] || "직접 만든 웹앱이에요."}</p>
              <span className="pf-count">{room.apps.length}점</span>
            </div>
            <div className="pf-grid">
              {room.apps.map((app) => (
                <article key={app.id} className="pf-work">
                  <a className="pf-frame" href={app.url} target="_blank" rel="noopener noreferrer" aria-label={`${app.title} 열기`}>
                    <span className="pf-mat"><Shot app={app} /></span>
                  </a>
                  <div className="pf-label">
                    <h3>{app.title}</h3>
                    <p>{app.description}</p>
                    <div className="pf-label-links">
                      <a href={app.url} target="_blank" rel="noopener noreferrer">웹앱 열기 <ArrowUpRight size={15} /></a>
                      <button className="pf-guide-btn" onClick={() => setGuideApp(app)}><BookOpen size={15} /> 앱 안내</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </main>

      {guideApp && (
        <div className="pf-modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) setGuideApp(null); }}>
          <section className="pf-modal pf-guide" role="dialog" aria-modal="true" aria-labelledby="pf-guide-title">
            <div className="pf-modal-head">
              <h2 id="pf-guide-title">{guideApp.title}</h2>
              <button aria-label="닫기" onClick={() => setGuideApp(null)}><X size={18} /></button>
            </div>
            <GuideBody app={guideApp} />
            <div className="pf-modal-actions">
              <button className="pf-btn" onClick={() => setGuideApp(null)}>닫기</button>
              <a className="pf-btn primary" href={guideApp.url} target="_blank" rel="noopener noreferrer">웹앱 열기 <ArrowUpRight size={15} /></a>
            </div>
          </section>
        </div>
      )}

      <footer className="pf-foot">
        <b>지연샘의 웹앱 갤러리</b>
        <span>모든 웹앱은 GitHub Pages에서 무료로 열려요. <a href="https://github.com/hongji33" target="_blank" rel="noopener noreferrer">GitHub 저장소 보기</a></span>
      </footer>
    </div>
  );
}
