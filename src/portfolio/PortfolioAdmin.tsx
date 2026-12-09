import { useEffect, useState } from "react";
import {
  ArrowDown, ArrowLeft, ArrowUp, Eye, EyeOff, ImagePlus, KeyRound, Lock, LogOut, Pencil, Plus, RefreshCw, Save, Trash2, Unlock, X,
} from "lucide-react";
import { OWNER, SHOT_DIR, slugFromUrl } from "./data";
import { imageFileToBase64, readRemote, TOKEN_KEY, uploadFile, writeRemote } from "./github";
import { Shot } from "./Portfolio";
import { decryptText, deriveKey, encryptText, makeCheck, newSalt, verifyCheck } from "./secret";
import type { PortfolioApp, PortfolioData } from "./types";
import "./portfolio.css";

// Light lock in front of the admin page. Only the SHA-256 of the PIN is kept here.
// Real protection is the GitHub token: without it nothing can be saved.
const ADMIN_PIN_HASH = "7435242c50614bf90b6cf5f4eaed709af3afea3bf9c0c71f2383f4bb5f33d84c";
const GATE_KEY = "teacher-studio:admin-open";

async function sha256Hex(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function AdminGate({ onOpen }: { onOpen: () => void }) {
  const [pin, setPin] = useState("");
  const [wrong, setWrong] = useState(false);
  async function check() {
    if ((await sha256Hex(pin.trim())) === ADMIN_PIN_HASH) {
      sessionStorage.setItem(GATE_KEY, "1");
      onOpen();
    } else {
      setWrong(true);
      setPin("");
    }
  }
  return (
    <div className="pf">
      <main className="pf-admin-main">
        <section className="pf-login pf-gate">
          <h1><Lock size={24} /> 관리자 비밀번호</h1>
          <p>전시 관리는 선생님만 들어갈 수 있어요.</p>
          <div className="pf-login-row">
            <input id="pf-admin-pin" type="password" inputMode="numeric" autoFocus value={pin} onChange={(e) => { setPin(e.target.value); setWrong(false); }} onKeyDown={(e) => e.key === "Enter" && void check()} placeholder="비밀번호" autoComplete="off" />
            <button className="pf-btn primary" onClick={() => void check()} disabled={!pin.trim()}>들어가기</button>
          </div>
          {wrong && <p className="pf-error" role="alert">비밀번호가 맞지 않아요.</p>}
          <a className="pf-btn small" href="#/"><ArrowLeft size={15} /> 갤러리로 돌아가기</a>
        </section>
      </main>
    </div>
  );
}

export default function PortfolioAdmin() {
  const [open, setOpen] = useState(() => sessionStorage.getItem(GATE_KEY) === "1");
  return open ? <AdminPanel /> : <AdminGate onOpen={() => setOpen(true)} />;
}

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
  return { id: "", title: "", description: "", url: "", repo: "", category, screenshot: "", visible: true, order, guide: "", isNew: true, address: "" };
}

function AdminPanel() {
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
  const [draftNote, setDraftNote] = useState("");
  const [noteKey, setNoteKey] = useState<CryptoKey | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [notePass, setNotePass] = useState("");

  useEffect(() => { document.title = "포트폴리오 관리 · Teacher Studio"; }, []);
  useEffect(() => { if (token) void load(token); }, [token]);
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

  async function load(t = token) {
    setBusy(true);
    setError("");
    try {
      const remote = await readRemote(t);
      setData(remote.data);
      setSha(remote.sha);
      setNoteKey(null);
      setNotes({});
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

  async function unlockNotes() {
    if (!data) return;
    const pass = notePass;
    setBusy(true);
    setError("");
    try {
      if (!data.secretSalt || !data.secretCheck) {
        if (pass.length < 8) throw Error("메모 비밀번호는 8자 이상으로 정해 주세요. 학생이 짐작하기 어려운 것으로요.");
        const salt = newSalt();
        const key = await deriveKey(pass, salt);
        update({ ...data, secretSalt: salt, secretCheck: await makeCheck(key) });
        setNoteKey(key);
        setNotes({});
        setNotice("메모 비밀번호를 정했어요. '변경사항 저장'을 눌러야 저장돼요. 잊어버리면 메모를 열 수 없어요.");
      } else {
        const key = await deriveKey(pass, data.secretSalt);
        if (!(await verifyCheck(key, data.secretCheck))) throw Error("메모 비밀번호가 맞지 않아요.");
        const opened: Record<string, string> = {};
        for (const a of data.apps) if (a.secret) opened[a.id] = await decryptText(key, a.secret).catch(() => "(메모를 열 수 없어요)");
        setNoteKey(key);
        setNotes(opened);
      }
      setNotePass("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  function lockNotes() {
    setNoteKey(null);
    setNotes({});
  }
  function openDraft(next: Draft) {
    setDraft(next);
    setDraftNote(notes[next.id] || "");
  }

  async function saveDraft() {
    if (!data || !draft) return;
    const { address, isNew, ...rest } = draft;
    void address;
    const app: PortfolioApp = { ...rest, title: rest.title.trim(), description: rest.description.trim(), guide: rest.guide.split("\n").map((l) => l.trim()).filter(Boolean).join("\n"), category: rest.category.trim() || "기타" };
    if (!app.title || !/^https?:\/\//.test(app.url)) {
      setError("웹앱 주소와 이름을 확인해 주세요.");
      return;
    }
    const id = isNew ? app.id || uniqueId(data, slugFromUrl(app.url)) : app.id;
    if (noteKey) {
      const note = draftNote.trim();
      app.secret = note ? await encryptText(noteKey, note) : undefined;
      setNotes((prev) => ({ ...prev, [id]: note }));
    }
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

  const nav = (
    <nav className="pf-nav pf-nav-admin" aria-label="관리 메뉴">
      <a className="pf-logo" href="#/">
        <b>지연샘의 웹앱 갤러리</b>
        <span>전시 관리</span>
      </a>
      <div />
      <div className="pf-nav-tools">
        <a className="pf-btn small" href="#/"><ArrowLeft size={15} /> 갤러리 보기</a>
        {token && <button className="pf-btn small" onClick={() => void load()} disabled={busy} aria-label="새로고침"><RefreshCw size={15} /></button>}
        {token && <button className="pf-btn small" onClick={signOut} aria-label="나가기"><LogOut size={15} /></button>}
      </div>
    </nav>
  );

  return (
    <div className="pf">
      {nav}
      <main className="pf-admin-main">
        {!token ? (
          <section className="pf-login">
            <h1><KeyRound size={24} /> 관리자 확인</h1>
            <p>
              전시 목록은 GitHub 저장소의 <code>public/portfolio.json</code> 파일에 저장돼요. 이 파일을 고칠 수 있는
              GitHub 토큰을 한 번 입력하면 여기서 웹앱을 추가하거나 삭제할 수 있어요.
            </p>
            <ol>
              <li><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">GitHub 토큰 만들기</a>를 엽니다 (Fine-grained token).</li>
              <li>Repository access에서 <b>Only select repositories → teacher-studio</b>를 고릅니다.</li>
              <li>Permissions의 <b>Contents</b>를 <b>Read and write</b>로 바꾸고 토큰을 만듭니다.</li>
              <li>만들어진 토큰(github_pat_…)을 아래에 붙여 넣습니다.</li>
            </ol>
            <div className="pf-login-row">
              <input id="pf-token" type="password" value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && signIn()} placeholder="github_pat_…" autoComplete="off" />
              <button className="pf-btn primary" onClick={signIn} disabled={!tokenInput.trim()}>확인</button>
            </div>
            <label className="pf-check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> 이 기기에서 기억하기 (공용 컴퓨터에서는 끄세요)</label>
          </section>
        ) : (
          <>
            <div className="pf-admin-head">
              <div>
                <h1>전시 관리</h1>
                <p>웹앱 {apps.length}개 · 공개 {apps.filter((a) => a.visible).length}개. 맨 위 5개가 첫 화면 벽에 걸려요. 바꾼 뒤 <b>변경사항 저장</b>을 눌러 주세요.</p>
              </div>
              <div className="pf-actions">
                <button className="pf-btn" disabled={!data || busy} onClick={() => data && openDraft(blankDraft(data.categories[0] || "기타", 0))}><Plus size={16} /> 웹앱 추가</button>
                <button className="pf-btn primary" disabled={!dirty || busy} onClick={() => void publish()}><Save size={16} /> {busy ? "처리 중…" : dirty ? "변경사항 저장" : "저장됨"}</button>
              </div>
            </div>

            {error && <div className="pf-error" role="alert">{error}</div>}
            {!data && busy && <p className="pf-status">불러오는 중…</p>}

            {data && (
              <div className="pf-lockbar">
                {noteKey ? (
                  <>
                    <Unlock size={16} /> <span>선생님 메모가 열려 있어요. 각 웹앱의 비밀번호 메모가 아래에 보여요.</span>
                    <button className="pf-btn small" onClick={lockNotes}><Lock size={14} /> 잠그기</button>
                  </>
                ) : (
                  <>
                    <Lock size={16} />
                    <span>{data.secretSalt ? "선생님 메모(비밀번호 등)를 보려면 메모 비밀번호를 넣어 주세요." : "교사·반별 비밀번호를 적어 둘 메모 비밀번호를 정해요 (8자 이상)."}</span>
                    <input id="pf-note-pass" type="password" value={notePass} onChange={(e) => setNotePass(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void unlockNotes()} placeholder="메모 비밀번호" autoComplete="off" />
                    <button className="pf-btn small" disabled={busy || !notePass} onClick={() => void unlockNotes()}>{data.secretSalt ? "메모 열기" : "정하기"}</button>
                  </>
                )}
              </div>
            )}

            <section className="pf-list">
              {apps.map((app, i) => (
                <div key={app.id} className={app.visible ? "pf-row" : "pf-row pf-hidden"}>
                  <div className="pf-row-shot"><span className="pf-mat"><Shot app={app} /></span></div>
                  <div className="pf-row-text">
                    <b>{app.title}</b>{!app.visible && <span className="pf-tag">숨김</span>}{i < 5 && app.visible && <span className="pf-tag">첫 화면</span>}{app.secret && !noteKey && <span className="pf-tag">메모 잠김</span>}
                    <small>{app.category} · <a href={app.url} target="_blank" rel="noopener noreferrer">{app.url.replace(/^https?:\/\//, "")}</a></small>
                    <p>{app.description}</p>
                    {noteKey && notes[app.id] && <div className="pf-secret">{notes[app.id]}</div>}
                  </div>
                  <div className="pf-row-actions">
                    <button aria-label="위로" title="위로" disabled={i === 0} onClick={() => move(app.id, -1)}><ArrowUp size={16} /></button>
                    <button aria-label="아래로" title="아래로" disabled={i === apps.length - 1} onClick={() => move(app.id, 1)}><ArrowDown size={16} /></button>
                    <button aria-label={app.visible ? "숨기기" : "보이기"} title={app.visible ? "공개 중 (누르면 숨김)" : "숨김 (누르면 공개)"} onClick={() => toggle(app.id)}>{app.visible ? <Eye size={16} /> : <EyeOff size={16} />}</button>
                    <button aria-label="수정" title="수정" onClick={() => openDraft({ ...app, isNew: false, address: app.url })}><Pencil size={16} /></button>
                    <button aria-label="삭제" title="삭제" className="danger" onClick={() => remove(app)}><Trash2 size={16} /></button>
                  </div>
                </div>
              ))}
            </section>
          </>
        )}
      </main>

      {draft && data && (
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
              <label className="full">간단한 소개<textarea id="pf-desc" rows={3} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="어떤 수업·업무에 쓰는 웹앱인지 한두 문장으로 적어 주세요." /></label>
              <label className="full">앱 안내 (모두에게 보여요, 한 줄에 한 단계)<textarea id="pf-guide" rows={4} value={draft.guide} onChange={(e) => setDraft({ ...draft, guide: e.target.value })} placeholder={"예: 반 비밀번호 4자리로 입장해요.\n퀴즈를 풀고 그림을 올려요."} />
                <span className="pf-hint">실제 비밀번호는 여기 쓰지 마세요. 학생도 볼 수 있어요.</span>
              </label>
              <label className="full">선생님 메모 (나만 보기, 암호화)
                {noteKey ? (
                  <textarea id="pf-note" rows={3} value={draftNote} onChange={(e) => setDraftNote(e.target.value)} placeholder={"예: 교사 비번 ____ / 3-1반 ____ / 3-2반 ____"} />
                ) : (
                  <span className="pf-hint">목록 위에서 메모 비밀번호를 넣어 메모를 열면 여기에 쓸 수 있어요.</span>
                )}
              </label>
              <label>분류 (전시실)
                <input id="pf-category" list="pf-categories" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} />
                <datalist id="pf-categories">{data.categories.map((c) => <option key={c} value={c} />)}</datalist>
              </label>
              <label>GitHub 저장소 (선택)<input id="pf-repo" value={draft.repo} onChange={(e) => setDraft({ ...draft, repo: e.target.value })} placeholder="https://github.com/…" /></label>
              <div className="pf-field full">
                <span>캡처 화면</span>
                <div className="pf-shot-preview">{draft.url ? <span className="pf-mat"><Shot app={draft} /></span> : <div className="pf-shot pf-shot-empty">주소를 입력하면 미리보기가 나와요</div>}</div>
                <div className="pf-shot-buttons">
                  <label className="pf-btn small"><ImagePlus size={15} /> 내 캡처 이미지 올리기
                    <input type="file" accept="image/*" hidden disabled={busy || !draft.url} onChange={(e) => void pickScreenshot(e.target.files?.[0])} />
                  </label>
                  {draft.screenshot && <button className="pf-btn small" onClick={() => setDraft({ ...draft, screenshot: "" })}>자동 캡처로 되돌리기</button>}
                </div>
                <span className="pf-hint">이미지를 올리지 않으면, 저장 후 사이트가 다시 배포될 때 웹앱 첫 화면을 자동으로 캡처해요 (2~3분).</span>
              </div>
            </div>
            <div className="pf-modal-actions">
              <button className="pf-btn" onClick={() => setDraft(null)}>취소</button>
              <button className="pf-btn primary" disabled={busy || !draft.title.trim() || !draft.url} onClick={() => void saveDraft()}>{draft.isNew ? "목록에 추가" : "수정 완료"}</button>
            </div>
          </section>
        </div>
      )}
      {notice && <div className="pf-toast" role="status">{notice}<button aria-label="알림 닫기" onClick={() => setNotice("")}><X size={15} /></button></div>}
    </div>
  );
}
