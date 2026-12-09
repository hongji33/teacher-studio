import { useEffect, useState } from "react";
import {
  ArrowDown, ArrowLeft, ArrowUp, Eye, EyeOff, ImagePlus, KeyRound, LogOut, Pencil, Plus, RefreshCw, Save, Trash2, X,
} from "lucide-react";
import { OWNER, SHOT_DIR, slugFromUrl } from "./data";
import { imageFileToBase64, readRemote, TOKEN_KEY, uploadFile, writeRemote } from "./github";
import { Shot } from "./Portfolio";
import type { PortfolioApp, PortfolioData } from "./types";
import "../styles.css";
import "./portfolio.css";

const PAGES_BASE = `https://${OWNER}.github.io/`;

function storedToken() {
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || "";
}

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

function blankDraft(category: string, order: number): Draft {
  return { id: "", title: "", description: "", url: "", repo: "", category, screenshot: "", visible: true, order, isNew: true, address: "" };
}

export default function PortfolioAdmin() {
  const [token, setToken] = useState(storedToken);
  const [tokenInput, setTokenInput] = useState("");
  const [remember, setRemember] = useState(true);
  const [data, setData] = useState<PortfolioData | null>(null);
  const [sha, setSha] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);

  useEffect(() => { document.title = "포트폴리오 관리 · Teacher Studio"; }, []);
  useEffect(() => { if (token) void load(token); }, [token]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function load(t = token) {
    setBusy(true);
    setError("");
    try {
      const remote = await readRemote(t);
      setData(remote.data);
      setSha(remote.sha);
      setDirty(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function signIn() {
    const t = tokenInput.trim();
    if (!t) return;
    (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t);
    setTokenInput("");
    setToken(t);
  }
  function signOut() {
    if (dirty && !confirm("저장하지 않은 변경사항이 있습니다. 그래도 나갈까요?")) return;
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    setToken("");
    setData(null);
  }

  function update(next: PortfolioData) {
    setData(next);
    setDirty(true);
  }
  const apps = data ? [...data.apps].sort((a, b) => a.order - b.order) : [];

  function move(id: string, delta: number) {
    if (!data) return;
    const list = [...apps];
    const i = list.findIndex((a) => a.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    update({ ...data, apps: list.map((a, order) => ({ ...a, order })) });
  }
  function toggle(id: string) {
    if (!data) return;
    update({ ...data, apps: data.apps.map((a) => (a.id === id ? { ...a, visible: !a.visible } : a)) });
  }
  function remove(app: PortfolioApp) {
    if (!data || !confirm(`'${app.title}'을(를) 포트폴리오에서 삭제할까요?\n(웹앱 자체는 지워지지 않습니다.)`)) return;
    update({ ...data, apps: data.apps.filter((a) => a.id !== app.id) });
  }

  function saveDraft() {
    if (!data || !draft) return;
    const { address, isNew, ...rest } = draft;
    void address;
    const app: PortfolioApp = { ...rest, title: rest.title.trim(), description: rest.description.trim(), category: rest.category.trim() || "기타" };
    if (!app.title || !/^https?:\/\//.test(app.url)) {
      setError("웹앱 주소와 이름을 확인해 주세요.");
      return;
    }
    const id = isNew ? app.id || uniqueId(data, slugFromUrl(app.url)) : app.id;
    const categories = data.categories.includes(app.category) ? data.categories : [...data.categories, app.category];
    const appsNext = isNew
      ? [{ ...app, id }, ...apps].map((a, order) => ({ ...a, order }))
      : data.apps.map((a) => (a.id === app.id ? app : a));
    update({ ...data, categories, apps: appsNext });
    setDraft(null);
    setError("");
  }

  async function pickScreenshot(file: File | undefined) {
    if (!file || !draft || !data) return;
    setBusy(true);
    setError("");
    try {
      const id = draft.id || uniqueId(data!, slugFromUrl(draft.url));
      const path = `${SHOT_DIR}/${id}.jpg`;
      await uploadFile(token, path, await imageFileToBase64(file), `포트폴리오 캡처 화면 올리기: ${draft.title || id}`);
      setDraft({ ...draft, id, screenshot: `${path}?v=${Date.now()}` });
      setNotice("캡처 화면을 올렸어요. 아래 '저장'까지 눌러야 반영됩니다.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    if (!data || !dirty) return;
    setBusy(true);
    setError("");
    try {
      const newSha = await writeRemote(token, data, sha, "포트폴리오 웹앱 목록 수정");
      setSha(newSha);
      setDirty(false);
      setNotice("저장했어요. 포트폴리오 페이지에는 보통 1~5분 안에 반영됩니다.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="work-app">
      <header className="work-topbar">
        <a className="work-brand" href="#/portfolio/admin">
          <span className="brand-mark"><Pencil size={18} /></span>
          <span>포트폴리오 관리<small>웹앱 추가·수정·삭제</small></span>
        </a>
        <div className="top-actions">
          <a className="quiet-button" href="#/portfolio"><ArrowLeft size={16} /> 포트폴리오 보기</a>
          {token && <button className="quiet-button" onClick={() => void load()} disabled={busy}><RefreshCw size={16} /> 새로고침</button>}
          {token && <button className="quiet-button" onClick={signOut}><LogOut size={16} /> 나가기</button>}
        </div>
      </header>

      <main className="work-main">
        {!token ? (
          <section className="journal-section pf-login">
            <h2><KeyRound size={18} /> 관리자 확인</h2>
            <p>
              목록은 GitHub 저장소의 <code>public/portfolio.json</code> 파일에 저장돼요. 이 파일을 고칠 수 있는
              GitHub 토큰을 한 번 입력하면 이 페이지에서 웹앱을 추가하거나 삭제할 수 있어요.
            </p>
            <ol>
              <li><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">GitHub 토큰 만들기</a>를 엽니다 (Fine-grained token).</li>
              <li>Repository access에서 <b>Only select repositories → teacher-studio</b>를 고릅니다.</li>
              <li>Permissions의 <b>Contents</b>를 <b>Read and write</b>로 바꾸고 토큰을 만듭니다.</li>
              <li>만들어진 토큰(github_pat_…)을 아래에 붙여 넣습니다.</li>
            </ol>
            <div className="pf-login-row">
              <input type="password" value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && signIn()} placeholder="github_pat_…" autoComplete="off" />
              <button className="primary-button" onClick={signIn} disabled={!tokenInput.trim()}>확인</button>
            </div>
            <label className="pf-check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> 이 기기에서 기억하기 (공용 컴퓨터에서는 끄세요)</label>
          </section>
        ) : (
          <>
            <section className="work-hero">
              <div>
                <p className="eyebrow">웹앱 {apps.length}개 · 공개 {apps.filter((a) => a.visible).length}개</p>
                <h1>포트폴리오 웹앱 관리</h1>
                <p className="hero-sub">추가·삭제·숨기기·순서를 바꾼 뒤 <b>변경사항 저장</b>을 눌러야 공개 페이지에 반영돼요.</p>
              </div>
              <div className="hero-actions">
                <button className="outline-button" disabled={!data || busy} onClick={() => data && setDraft(blankDraft(data.categories[0] || "기타", 0))}><Plus size={17} /> 웹앱 추가</button>
                <button className="primary-button" disabled={!dirty || busy} onClick={() => void publish()}><Save size={17} /> {busy ? "처리 중…" : dirty ? "변경사항 저장" : "저장됨"}</button>
              </div>
            </section>

            {error && <div className="sync-message error-message" role="alert">{error}</div>}
            {!data && busy && <p className="pf-empty">불러오는 중…</p>}

            <section className="pf-admin-list">
              {apps.map((app, i) => (
                <div key={app.id} className={app.visible ? "pf-row" : "pf-row pf-hidden"}>
                  <div className="pf-row-shot"><Shot app={app} /></div>
                  <div className="pf-row-text">
                    <b>{app.title}</b>
                    <small>{app.category} · <a href={app.url} target="_blank" rel="noopener noreferrer">{app.url.replace(/^https?:\/\//, "")}</a></small>
                    <p>{app.description}</p>
                  </div>
                  <div className="pf-row-actions">
                    <button aria-label="위로" disabled={i === 0} onClick={() => move(app.id, -1)}><ArrowUp size={15} /></button>
                    <button aria-label="아래로" disabled={i === apps.length - 1} onClick={() => move(app.id, 1)}><ArrowDown size={15} /></button>
                    <button aria-label={app.visible ? "숨기기" : "보이기"} title={app.visible ? "공개 중 (누르면 숨김)" : "숨김 (누르면 공개)"} onClick={() => toggle(app.id)}>{app.visible ? <Eye size={15} /> : <EyeOff size={15} />}</button>
                    <button aria-label="수정" onClick={() => setDraft({ ...app, isNew: false, address: app.url })}><Pencil size={15} /></button>
                    <button aria-label="삭제" className="danger" onClick={() => remove(app)}><Trash2 size={15} /></button>
                  </div>
                </div>
              ))}
            </section>
          </>
        )}
      </main>

      {draft && data && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setDraft(null); }}>
          <section className="edit-modal" role="dialog" aria-modal="true" aria-labelledby="pf-edit-title">
            <div className="modal-head">
              <div><span className="modal-kicker">포트폴리오</span><h2 id="pf-edit-title">{draft.isNew ? "웹앱 추가" : "웹앱 수정"}</h2></div>
              <button className="close-button" aria-label="닫기" onClick={() => setDraft(null)}><X size={19} /></button>
            </div>
            <div className="form-grid">
              <label className="full-field">웹앱 주소 또는 저장소 이름
                <input autoFocus={draft.isNew} value={draft.address} placeholder="예: art-vp 또는 https://hongji33.github.io/art-vp/"
                  onChange={(e) => { const n = normalizeAddress(e.target.value); setDraft({ ...draft, address: e.target.value, url: n.url, repo: n.repo || draft.repo }); }} />
                {draft.url && <small className="pf-hint">열리는 주소: {draft.url}</small>}
              </label>
              <label className="full-field">이름<input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="예: 원근법 배우기" /></label>
              <label className="full-field">간단한 소개<textarea rows={3} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="어떤 수업·업무에 쓰는 웹앱인지 한두 문장으로 적어 주세요." /></label>
              <label>분류
                <input list="pf-categories" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} />
                <datalist id="pf-categories">{data.categories.map((c) => <option key={c} value={c} />)}</datalist>
              </label>
              <label>GitHub 저장소 (선택)<input value={draft.repo} onChange={(e) => setDraft({ ...draft, repo: e.target.value })} placeholder="https://github.com/…" /></label>
              <div className="full-field pf-shot-field">
                <span>캡처 화면</span>
                <div className="pf-shot-preview">{draft.url ? <Shot app={draft} /> : <div className="pf-shot pf-shot-empty">주소를 입력하면 미리보기가 나와요</div>}</div>
                <div className="pf-shot-buttons">
                  <label className="outline-button compact"><ImagePlus size={15} /> 내 캡처 이미지 올리기
                    <input type="file" accept="image/*" hidden disabled={busy || !draft.url} onChange={(e) => void pickScreenshot(e.target.files?.[0])} />
                  </label>
                  {draft.screenshot && <button className="outline-button compact" onClick={() => setDraft({ ...draft, screenshot: "" })}>자동 캡처로 되돌리기</button>}
                </div>
                <small className="pf-hint">이미지를 올리지 않으면 웹앱 화면을 자동으로 캡처해서 보여 줘요.</small>
              </div>
            </div>
            <div className="modal-actions">
              <button className="outline-button" onClick={() => setDraft(null)}>취소</button>
              <button className="primary-button" disabled={busy || !draft.title.trim() || !draft.url} onClick={saveDraft}>{draft.isNew ? "목록에 추가" : "수정 완료"}</button>
            </div>
          </section>
        </div>
      )}
      {notice && <div className="notice-toast" role="status">{notice}<button aria-label="알림 닫기" onClick={() => setNotice("")}><X size={15} /></button></div>}
    </div>
  );
}
