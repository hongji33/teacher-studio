import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ExternalLink, Github, LayoutGrid, Search, Settings } from "lucide-react";
import { loadPortfolio, screenshotSrc } from "./data";
import type { PortfolioApp, PortfolioData } from "./types";
import "../styles.css";
import "./portfolio.css";

export function Shot({ app }: { app: PortfolioApp }) {
  const [failed, setFailed] = useState(false);
  const src = screenshotSrc(app);
  useEffect(() => setFailed(false), [src]);
  if (failed)
    return (
      <div className="pf-shot pf-shot-empty" aria-hidden="true">
        <LayoutGrid size={28} />
        <span>{app.title}</span>
      </div>
    );
  return (
    <img className="pf-shot" src={src} alt={`${app.title} 화면`} loading="lazy" onError={() => setFailed(true)} />
  );
}

export default function Portfolio() {
  const [data, setData] = useState<PortfolioData | null>(null);
  const [error, setError] = useState("");
  const [category, setCategory] = useState("전체");
  const [query, setQuery] = useState("");

  useEffect(() => {
    document.title = "포트폴리오 · Teacher Studio";
    loadPortfolio().then(setData, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const apps = useMemo(
    () => (data?.apps || []).filter((a) => a.visible).sort((a, b) => a.order - b.order),
    [data],
  );
  const categories = useMemo(
    () => (data?.categories || []).filter((c) => apps.some((a) => a.category === c)),
    [data, apps],
  );
  const q = query.trim().toLowerCase();
  const shown = apps.filter(
    (a) =>
      (category === "전체" || a.category === category) &&
      (!q || [a.title, a.description, a.category].join(" ").toLowerCase().includes(q)),
  );

  return (
    <div className="work-app">
      <header className="work-topbar">
        <a className="work-brand" href="#/portfolio">
          <span className="brand-mark"><LayoutGrid size={20} /></span>
          <span>웹앱 포트폴리오<small>수업과 업무를 위해 만든 웹앱</small></span>
        </a>
        <div className="top-actions">
          <a className="quiet-button" href="#/"><ArrowLeft size={16} /> 업무기록</a>
          <a className="quiet-button" href="#/portfolio/admin"><Settings size={16} /> 관리</a>
        </div>
      </header>

      <main className="work-main">
        <section className="work-hero">
          <div>
            <p className="eyebrow"><LayoutGrid size={15} /> 직접 만든 웹앱 {apps.length}개</p>
            <h1>교실에서 쓰려고 만든<br className="mobile-break" /> 웹앱을 모았어요.</h1>
            <p className="hero-sub">카드를 누르면 웹앱이 새 탭에서 열립니다.</p>
          </div>
        </section>

        <div className="pf-toolbar">
          <div className="pf-chips" role="tablist" aria-label="분류">
            {["전체", ...categories].map((c) => (
              <button key={c} role="tab" aria-selected={category === c} className={category === c ? "pf-chip active" : "pf-chip"} onClick={() => setCategory(c)}>
                {c}
              </button>
            ))}
          </div>
          <label className="search-box pf-search">
            <Search size={17} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="웹앱 검색" />
          </label>
        </div>

        {error && <div className="sync-message error-message" role="alert">{error}</div>}
        {!data && !error && <p className="pf-empty">불러오는 중…</p>}
        {data && !shown.length && <p className="pf-empty">조건에 맞는 웹앱이 없어요.</p>}

        <section className="pf-grid">
          {shown.map((app) => (
            <article key={app.id} className="pf-card">
              <a className="pf-shot-link" href={app.url} target="_blank" rel="noopener noreferrer">
                <Shot app={app} />
              </a>
              <div className="pf-body">
                <span className="pf-cat">{app.category}</span>
                <h2><a href={app.url} target="_blank" rel="noopener noreferrer">{app.title}</a></h2>
                <p>{app.description}</p>
                <div className="pf-links">
                  <a className="primary-button" href={app.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} /> 열기</a>
                  {app.repo && <a className="outline-button" href={app.repo} target="_blank" rel="noopener noreferrer"><Github size={15} /> 코드</a>}
                </div>
              </div>
            </article>
          ))}
        </section>
        <p className="pf-note">화면 캡처가 처음 표시될 때는 몇 초 정도 걸릴 수 있어요.</p>
      </main>
    </div>
  );
}
