import { useEffect, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Eye, EyeOff, Lock, LogOut, Pencil, Plus, RefreshCw, Save, Trash2, X } from "lucide-react";
import { adminLoad, adminSave, API_URL } from "./api";
import { loadBundled, OWNER, slugFromUrl } from "./data";
import { Shot } from "./Portfolio";
import type { PortfolioApp, PortfolioData } from "./types";
import "./portfolio.css";

const PW_KEY = "teacher-studio:admin-pw";
const PAGES_BASE = `https://${OWNER}.github.io/`;

/** "art-vp", a GitHub repo link or a Pages link all become the same app address. */
function normalizeAddress(input: string) {
  const v = input.trim();
  const repo = v.match(/^https?:\/\/github\.com\/([^/]+)\/([^/?#]+)/i);
  if (repo) return { url: `https://${repo[1].toLowerCase()}.github.io/${repo[2]}/`, repo: `https://github.com/${repo[1]}/${repo[2]}` };
  if (/^[\w.-]+$/.test(v)) return { url: `${PAGES_BASE}${v}/`, repo: `https://github.com/${OWNER}/${v}` };
  const pages = v.match(/^https?:\/\/([^.]+)\.github\.io\/([^/?#]+)/i);
  if (pages) return { url: v, repo: `https://github.com/${pages[1]}/${pages[2]}` };
  return { url: v, repo: "" };
}

function uniqueId(data: PortfolioData, base: string) {
  let id = base;
  for (let n = 2; data.apps.some((a) => a.id === id); n++) id = `${base}-${n}`;
  return id;
}

type Draft = PortfolioApp & { isNew: boolean; address: string };

function blankDraft(category: string): Draft {
  return { id: "", title: "", description: "", url: "", repo: "", category, screenshot: "", visible: true, order: 0, guide: "", note: "", isNew: true, address: "" };
}

function Nav({ onRefresh, onLogout, busy }: { onRefresh?: () => void; onLogout?: () => void; busy?: boolean }) {
  return (
    <nav className="pf-nav pf-nav-admin" aria-label="관리 메뉴">
      <a className="pf-logo" href="#/">
        <b>지연샘의 웹앱 갤러리</b>
        <span>전시 관리</span>
      </a>
      <div />
      <div className="pf-nav-tools">
        <a className="pf-btn small" href="#/"><ArrowLeft size={15} /> 갤러리 보기</a>
        {onRefresh && <button className="pf-btn small" onClick={onRefresh} disabled={busy} aria-label="새로고침" title="새로고침"><RefreshCw size={15} /></button>}
        {onLogout && <button className="pf-btn small" onClick={onLogout} aria-label="나가기" title="나가기"><LogOut size={15} /></button>}
      </div>
    </nav>
  );
}

function SetupNeeded() {
  return (
    <div className="pf">
      <Nav />
      <main className="pf-admin-main">
        <section className="pf-login">
          <h1><Lock size={24} /> 관리 기능 준비 중</h1>
          <p>관리 페이지에서 저장하려면 구글 Apps Script 저장소를 한 번 연결해야 해요.</p>
          <ol>
            <li>저장소의 <code>apps-script/Code.gs</code> 내용을 script.google.com 새 프로젝트에 붙여 넣어요.</li>
            <li>배포 → 새 배포 → 웹 앱 (실행: 나, 액세스: 모든 사용자)으로 배포하고 웹 앱 URL을 복사해요.</li>
            <li>저장소의 <code>src/portfolio/config.json</code>의 <code>apiUrl</code>에 그 URL을 넣어 저장해요.</li>
          </ol>
        </section>
      </main>
    </div>
  );
}

export default function PortfolioAdmin() {
  const [password, setPassword] = useState(() => sessionStorage.getItem(PW_KEY) || "");
  const [pinInput, setPinInput] = useState("");
  const [data, setData] = useState<PortfolioData | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);

  useEffect(() => { document.title = "전시 관리 · 지연샘의 웹앱 갤러리"; }, []);
  useEffect(() => { if (password && API_URL) void load(password); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (!API_URL) return <SetupNeeded />;

  async function load(pw: string) {
    setBusy(true);
    setError("");
    try {
      // Nothing saved in the store yet: start from the list bundled with the site.
      const remote = (await adminLoad(pw)) || (await loadBundled());
      sessionStorage.setItem(PW_KEY, pw);
      setPassword(pw);
      setData(remote);
      setDirty(false);
    } catch (e) {
      if (!data) {
        sessionStorage.removeItem(PW_KEY);
        setPassword("");
      }
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function signIn() {
    const pw = pinInput.trim();
    if (!pw) return;
    setPinInput("");
    void load(pw);
  }
  function signOut() {
    if (dirty && !confirm("저장하지 않은 변경사항이 있어요. 그래도 나갈까요?")) return;
    sessionStorage.removeItem(PW_KEY);
    setPassword("");
    setData(null);
    setDirty(false);
  }

  if (!password || !data) {
    return (
      <div className="pf">
        <Nav />
        <main className="pf-admin-main">
          <section className="pf-login pf-gate">
            <h1><Lock size={24} /> 관리자 비밀번호</h1>
            <p>전시 관리는 선생님만 들어갈 수 있어요.</p>
            <div className="pf-login-row">
              <input id="pf-admin-pin" type="password" inputMode="numeric" autoFocus value={pinInput} onChange={(e) => { setPinInput(e.target.value); setError(""); }} onKeyDown={(e) => e.key === "Enter" && signIn()} placeholder="비밀번호" autoComplete="off" />
              <button className="pf-btn primary" onClick={signIn} disabled={busy || !pinInput.trim()}>{busy ? "확인 중…" : "들어가기"}</button>
            </div>
            {error && <p className="pf-error" role="alert">{error}</p>}
          </section>
        </main>
      </div>
    );
  }

  const apps = [...data.apps].sort((a, b) => a.order - b.order);
  const featured = new Set(apps.filter((a) => a.visible).slice(0, 5).map((a) => a.id));

  function update(next: PortfolioData) {
    setData(next);
    setDirty(true);
  }
  function move(id: string, delta: number) {
    const list = [...apps];
    const i = list.findIndex((a) => a.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    update({ ...data!, apps: list.map((a, order) => ({ ...a, order })) });
  }
  function toggle(id: string) {
    update({ ...data!, apps: data!.apps.map((a) => (a.id === id ? { ...a, visible: !a.visible } : a)) });
  }
  function remove(app: PortfolioApp) {
    if (!confirm(`'${app.title}'을(를) 갤러리에서 삭제할까요?\n(웹앱 자체는 지워지지 않아요.)`)) return;
    update({ ...data!, apps: data!.apps.filter((a) => a.id !== app.id) });
  }
  function saveDraft() {
    if (!draft) return;
    const { address, isNew, ...rest } = draft;
    void address;
    const app: PortfolioApp = {
      ...rest,
      title: rest.title.trim(),
      description: rest.description.trim(),
      guide: rest.guide.split("\n").map((l) => l.trim()).filter(Boolean).join("\n"),
      note: (rest.note || "").trim() || undefined,
      screenshot: rest.screenshot.trim(),
      category: rest.category.trim() || "기타",
    };
    if (!app.title || !/^https?:\/\//.test(app.url)) {
      setError("웹앱 주소와 이름을 확인해 주세요.");
      return;
    }
    const id = isNew ? uniqueId(data!, slugFromUrl(app.url)) : app.id;
    const categories = data!.categories.includes(app.category) ? data!.categories : [...data!.categories, app.category];
    const next = isNew ? [{ ...app, id }, ...apps].map((a, order) => ({ ...a, order })) : data!.apps.map((a) => (a.id === app.id ? app : a));
    update({ ...data!, categories, apps: next });
    setDraft(null);
    setError("");
  }
  async function publish() {
    if (!dirty) return;
    setBusy(true);
    setError("");
    try {
      await adminSave(password, data!);
      setDirty(false);
      setNotice("저장했어요. 갤러리에 바로 반영돼요. 새 웹앱의 캡처 화면은 다음 배포 때(매일 새벽) 생겨요.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pf">
      <Nav onRefresh={() => (!dirty || confirm("저장하지 않은 변경사항이 사라져요. 새로 불러올까요?")) && void load(password)} onLogout={signOut} busy={busy} />
      <main className="pf-admin-main">
        <div className="pf-admin-head">
          <div>
            <h1>전시 관리</h1>
            <p>웹앱 {apps.length}개 · 공개 {apps.filter((a) => a.visible).length}개. 맨 위 5개가 첫 화면 벽에 걸려요. 바꾼 뒤 <b>변경사항 저장</b>을 눌러 주세요.</p>
          </div>
          <div className="pf-actions">
            <button className="pf-btn" disabled={busy} onClick={() => setDraft(blankDraft(data.categories[0] || "기타"))}><Plus size={16} /> 웹앱 추가</button>
            <button className="pf-btn primary" disabled={!dirty || busy} onClick={() => void publish()}><Save size={16} /> {busy ? "처리 중…" : dirty ? "변경사항 저장" : "저장됨"}</button>
          </div>
        </div>

        {error && <div className="pf-error" role="alert">{error}</div>}

        <section className="pf-list">
          {apps.map((app, i) => (
            <div key={app.id} className={app.visible ? "pf-row" : "pf-row pf-hidden"}>
              <div className="pf-row-shot"><span className="pf-mat"><Shot app={app} /></span></div>
              <div className="pf-row-text">
                <b>{app.title}</b>{!app.visible && <span className="pf-tag">숨김</span>}{featured.has(app.id) && <span className="pf-tag">첫 화면</span>}
                <small>{app.category} · <a href={app.url} target="_blank" rel="noopener noreferrer">{app.url.replace(/^https?:\/\//, "")}</a></small>
                <p>{app.description}</p>
                {app.note && <div className="pf-secret">{app.note}</div>}
              </div>
              <div className="pf-row-actions">
                <button aria-label="위로" title="위로" disabled={i === 0} onClick={() => move(app.id, -1)}><ArrowUp size={16} /></button>
                <button aria-label="아래로" title="아래로" disabled={i === apps.length - 1} onClick={() => move(app.id, 1)}><ArrowDown size={16} /></button>
                <button aria-label={app.visible ? "숨기기" : "보이기"} title={app.visible ? "공개 중 (누르면 숨김)" : "숨김 (누르면 공개)"} onClick={() => toggle(app.id)}>{app.visible ? <Eye size={16} /> : <EyeOff size={16} />}</button>
                <button aria-label="수정" title="수정" onClick={() => setDraft({ ...app, note: app.note || "", isNew: false, address: app.url })}><Pencil size={16} /></button>
                <button aria-label="삭제" title="삭제" className="danger" onClick={() => remove(app)}><Trash2 size={16} /></button>
              </div>
            </div>
          ))}
        </section>
      </main>

      {draft && (
        <div className="pf-modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) setDraft(null); }}>
          <section className="pf-modal" role="dialog" aria-modal="true" aria-labelledby="pf-edit-title">
            <div className="pf-modal-head">
              <h2 id="pf-edit-title">{draft.isNew ? "웹앱 추가" : "웹앱 수정"}</h2>
              <button aria-label="닫기" onClick={() => setDraft(null)}><X size={18} /></button>
            </div>
            <div className="pf-form">
              <label className="full">웹앱 주소 또는 저장소 이름
                <input id="pf-address" autoFocus={draft.isNew} value={draft.address} placeholder="예: art-vp 또는 https://hongji33.github.io/art-vp/"
                  onChange={(e) => { const n = normalizeAddress(e.target.value); setDraft({ ...draft, address: e.target.value, url: n.url, repo: n.repo || draft.repo }); }} />
                {draft.url && <span className="pf-hint">열리는 주소: {draft.url}</span>}
              </label>
              <label className="full">이름<input id="pf-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="예: 원근법 배우기" /></label>
              <label className="full">간단한 소개<textarea id="pf-desc" rows={2} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="어떤 수업·업무에 쓰는 웹앱인지 한두 문장으로 적어 주세요." /></label>
              <label className="full">앱 안내 (모두에게 보여요, 한 줄에 한 단계)<textarea id="pf-guide" rows={8} value={draft.guide} onChange={(e) => setDraft({ ...draft, guide: e.target.value })} placeholder={"대상: 3학년 감상 수업\n들어가기: 위 메뉴 '교사 관리실'\n비밀번호: 교사 비밀번호, 반 비밀번호 4자리\n학생은 반을 고르고 반 비밀번호로 입장해요.\n팁: 수업 전에 반 비밀번호를 칠판에 적어 두세요."} />
                <span className="pf-hint">줄 앞에 '대상:', '들어가기:', '비밀번호:', '팁:'을 붙이면 따로 보기 좋게 나와요. 나머지 줄은 순서대로 번호가 붙어요. 비밀번호는 종류만 쓰고 실제 번호는 아래 선생님 메모에 쓰세요.</span>
              </label>
              <label className="full">선생님 메모 (관리 페이지에서만 보여요)
                <textarea id="pf-note" rows={4} value={draft.note || ""} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder={"예: 교사 비번 ____ / 3-1반 ____ / 3-2반 ____\n선생님 칸 여는 주소: …"} />
                <span className="pf-hint">갤러리에는 보이지 않고, 관리자 비밀번호로 들어온 이 화면에서만 보여요.</span>
              </label>
              <label>분류 (전시실)
                <input id="pf-category" list="pf-categories" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} />
                <datalist id="pf-categories">{data.categories.map((c) => <option key={c} value={c} />)}</datalist>
              </label>
              <label>GitHub 저장소 (선택)<input id="pf-repo" value={draft.repo} onChange={(e) => setDraft({ ...draft, repo: e.target.value })} placeholder="https://github.com/…" /></label>
              <div className="pf-field full">
                <span>캡처 화면</span>
                <div className="pf-shot-preview">{draft.url ? <span className="pf-mat"><Shot app={{ ...draft, id: draft.id || slugFromUrl(draft.url) }} /></span> : <div className="pf-shot pf-shot-empty">주소를 입력하면 미리보기가 나와요</div>}</div>
                <span className="pf-hint">비워 두면 웹앱 첫 화면을 자동으로 캡처해요 (매일 새벽, 또는 사이트를 다시 배포할 때). 다른 그림을 쓰고 싶으면 이미지 주소를 넣어 주세요.</span>
                <input id="pf-shot" value={draft.screenshot} onChange={(e) => setDraft({ ...draft, screenshot: e.target.value })} placeholder="(선택) https://…/capture.png" />
              </div>
            </div>
            <div className="pf-modal-actions">
              <button className="pf-btn" onClick={() => setDraft(null)}>취소</button>
              <button className="pf-btn primary" disabled={!draft.title.trim() || !draft.url} onClick={saveDraft}>{draft.isNew ? "목록에 추가" : "수정 완료"}</button>
            </div>
          </section>
        </div>
      )}
      {notice && <div className="pf-toast" role="status">{notice}<button aria-label="알림 닫기" onClick={() => setNotice("")}><X size={15} /></button></div>}
    </div>
  );
}
