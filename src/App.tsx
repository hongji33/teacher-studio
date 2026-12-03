import { useMemo, useState } from "react";
import {
  CalendarDays,
  CircleHelp,
  Check,
  CheckCircle2,
  ChevronDown,
  Clipboard,
  FileText,
  Filter,
  LogIn,
  LogOut,
  Plus,
  Search,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import type { StudioData } from "./types";
import { localRepository } from "./lib/storage";
import { useDailySync } from "./lib/useDailySync";
import "./styles.css";

const CATEGORIES = ["부장", "연구", "기획", "교육과정1", "교육과정2", "연수", "기타업무", "개인"] as const;
const KINDS = ["한일", "할일", "일정", "메모(전송x)"] as const;
type Kind = (typeof KINDS)[number];
type Entry = {
  id: string;
  kind: Kind;
  category: string;
  workName: string;
  content: string;
  time: string;
  status: string;
  done: boolean;
  memo: string;
};
type DayLog = { marker: "ocean-work-log-v1"; journal: string; entries: Entry[] };
const EMPTY_DAY: DayLog = { marker: "ocean-work-log-v1", journal: "", entries: [] };

function dateKey(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}
function parseDay(raw?: string): DayLog {
  if (!raw) return { ...EMPTY_DAY, entries: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<DayLog>;
    if (parsed.marker === "ocean-work-log-v1" && Array.isArray(parsed.entries)) {
      return {
        marker: "ocean-work-log-v1",
        journal: typeof parsed.journal === "string" ? parsed.journal : "",
        entries: parsed.entries.filter((entry): entry is Entry =>
          !!entry && typeof entry.id === "string" && typeof entry.workName === "string"
        ),
      };
    }
  } catch { /* Older records were plain text; keep them as journal notes. */ }
  return { marker: "ocean-work-log-v1", journal: raw, entries: [] };
}
function packDay(day: DayLog) {
  return JSON.stringify({ marker: "ocean-work-log-v1", journal: day.journal, entries: day.entries });
}
function weekday(date: string) {
  const d = new Date(date + "T12:00:00");
  return ["일", "월", "화", "수", "목", "금", "토"][d.getDay()];
}
function newId() {
  return globalThis.crypto?.randomUUID?.() || "item-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
}
function blankEntry(date: string): Entry {
  return { id: newId(), kind: "할일", category: "연구", workName: "", content: "", time: "", status: "진행중", done: false, memo: "" };
}
function cleanCell(value: string) {
  return value.replace(/\t/g, " ").replace(/\r?\n/g, " / ");
}
function initialData(): StudioData {
  return localRepository.load();
}

export default function App() {
  const sync = useDailySync();
  const [data, setData] = useState<StudioData>(() => initialData());
  const [month, setMonth] = useState(dateKey().slice(0, 7));
  const [category, setCategory] = useState("전체");
  const [kind, setKind] = useState("전체");
  const [query, setQuery] = useState("");
  const [editor, setEditor] = useState<{ date: string; isNew: boolean; entry: Entry } | null>(null);
  const [journalDate, setJournalDate] = useState<string | null>(null);
  const [journalDraft, setJournalDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const daySource = sync.user && sync.ready ? sync.notes : (data.dailyNotes || {});
  const logs = useMemo(() => Object.fromEntries(
    Object.entries(daySource).map(([date, raw]) => [date, parseDay(raw)])
  ) as Record<string, DayLog>, [daySource]);
  const allRows = Object.entries(logs).flatMap(([date, day]) =>
    day.entries.map((entry) => ({ ...entry, date }))
  ).sort((a, b) => b.date.localeCompare(a.date) || a.workName.localeCompare(b.workName, "ko"));
  const months = Array.from(new Set([dateKey().slice(0, 7), ...allRows.map((row) => row.date.slice(0, 7))])).sort().reverse();
  const visibleRows = allRows.filter((row) =>
    (month === "전체" || row.date.startsWith(month)) &&
    (category === "전체" || row.category === category) &&
    (kind === "전체" || row.kind === kind) &&
    (!query || [row.workName, row.content, row.memo, row.category].join(" ").toLowerCase().includes(query.toLowerCase()))
  );
  const todayRows = allRows.filter((row) => row.date === dateKey());
  const openCount = allRows.filter((row) => row.kind === "할일" && !row.done).length;
  const monthCount = allRows.filter((row) => row.date.startsWith(dateKey().slice(0, 7))).length;

  async function saveDay(date: string, day: DayLog) {
    const packed = packDay(day);
    if (packed.length > 9500) {
      setNotice("하루 기록이 너무 깁니다. 비고나 일지 내용을 나누어 저장해 주세요.");
      return false;
    }
    if (sync.user) {
      const ok = await sync.save(date, packed);
      if (ok) setNotice("기록을 저장했습니다.");
      return ok;
    }
    try {
      const next = { ...data, dailyNotes: { ...(data.dailyNotes || {}), [date]: packed } };
      localRepository.save(next);
      setData(next);
      setNotice("이 브라우저에 저장했습니다.");
      return true;
    } catch {
      setNotice("저장하지 못했습니다. 입력 내용은 그대로 남아 있습니다.");
      return false;
    }
  }
  async function saveEntry() {
    if (!editor || saving || !editor.entry.workName.trim()) return;
    setSaving(true);
    const day = logs[editor.date] || { ...EMPTY_DAY, entries: [] };
    const exists = day.entries.some((row) => row.id === editor.entry.id);
    const nextEntries = exists
      ? day.entries.map((row) => row.id === editor.entry.id ? editor.entry : row)
      : [editor.entry, ...day.entries];
    const ok = await saveDay(editor.date, { ...day, entries: nextEntries });
    if (ok) setEditor(null);
    setSaving(false);
  }
  async function toggleDone(date: string, id: string) {
    const day = logs[date];
    if (!day) return;
    const next = day.entries.map((row) => row.id !== id ? row : {
      ...row,
      done: !row.done,
      status: row.done ? "진행중" : "완료",
    });
    await saveDay(date, { ...day, entries: next });
  }
  async function removeEntry(date: string, id: string) {
    if (!confirm("이 업무 기록을 삭제할까요?")) return;
    const day = logs[date];
    if (!day) return;
    await saveDay(date, { ...day, entries: day.entries.filter((row) => row.id !== id) });
  }
  async function saveJournal() {
    if (!journalDate || saving) return;
    setSaving(true);
    const day = logs[journalDate] || { ...EMPTY_DAY, entries: [] };
    const ok = await saveDay(journalDate, { ...day, journal: journalDraft });
    if (ok) setJournalDate(null);
    setSaving(false);
  }
  function openJournal(date = dateKey()) {
    setJournalDate(date);
    setJournalDraft(logs[date]?.journal || "");
  }
  function exportTsv() {
    const lines = visibleRows.map((row) => [
      row.date, weekday(row.date), row.kind, row.category, row.workName,
      row.done ? "TRUE" : "FALSE", row.content, row.time, row.status, "", row.memo,
    ].map(cleanCell).join("\t"));
    const tsv = lines.join("\n");
    void navigator.clipboard.writeText(tsv).then(
      () => setNotice("현재 목록을 시트에 붙여넣을 수 있도록 복사했습니다."),
      () => setNotice("복사 권한이 없습니다. 브라우저 주소창의 보안 연결을 확인해 주세요."),
    );
  }
  function createEntry(date = dateKey()) {
    setEditor({ date, isNew: true, entry: blankEntry(date) });
  }
  function startEdit(date: string, entry: Entry) {
    setEditor({ date, isNew: false, entry: { ...entry } });
  }
  const connected = sync.user ? (sync.ready ? "Google 계정에 동기화됨" : "온라인 연결 확인 중") : "이 브라우저에 저장";
  const journalDays = Object.entries(logs).filter(([, day]) => day.journal.trim()).sort(([a], [b]) => b.localeCompare(a));

  return (
    <div className="work-app">
      <header className="work-topbar">
        <a className="work-brand" href="#/">
          <span className="brand-mark"><CheckCircle2 size={20} /></span>
          <span>오션중 업무기록<small>업무와 메모를 한곳에</small></span>
        </a>
        <div className="top-actions">
          <button className="help-button" onClick={() => setShowHelp(true)}><CircleHelp size={16} /> 사용 방법</button>
          <span className="save-state"><i />{connected}</span>
          {sync.configured && !sync.checking && (
            sync.user ? (
              <>
                <button className="quiet-button" onClick={() => void sync.importDevice(data.dailyNotes || {})} disabled={!sync.ready || sync.busy}>
                  <Clipboard size={16} /> 기기 기록 옮기기
                </button>
                <button className="quiet-button" onClick={() => void sync.logout()} disabled={sync.busy}>
                  <LogOut size={16} /> 로그아웃
                </button>
              </>
            ) : (
              <button className="quiet-button" onClick={() => void sync.login()} disabled={sync.busy}>
                <LogIn size={16} /> Google 로그인
              </button>
            )
          )}
        </div>
      </header>

      <main className="work-main">
        <section className="work-hero">
          <div>
            <p className="eyebrow"><CalendarDays size={15} /> {new Date().getFullYear()}년 {new Date().getMonth() + 1}월 {new Date().getDate()}일 ({weekday(dateKey())})</p>
            <h1>오늘 업무를 기록하고,<br className="mobile-break" /> 필요한 메모를 모아두세요.</h1>
            <p className="hero-sub">끝낸 일, 할 일, 일정, 참고 메모를 날짜별로 정리합니다.</p>
          </div>
          <div className="hero-actions">
            <button className="primary-button" onClick={() => createEntry()}><Plus size={18} /> 업무 추가</button>
            <button className="outline-button" onClick={() => openJournal()}><StickyNote size={17} /> 일지·메모</button>
          </div>
        </section>

        {(sync.error || sync.message) && (
          <div className={sync.error ? "sync-message error-message" : "sync-message"} role={sync.error ? "alert" : "status"}>
            {sync.error || sync.message}
          </div>
        )}

        <section className="summary-grid" aria-label="업무 요약">
          <div className="summary-card"><span>오늘 기록</span><b>{todayRows.length}</b><small>업무·일정</small></div>
          <div className="summary-card"><span>남은 할 일</span><b>{openCount}</b><small>전체 기록 기준</small></div>
          <div className="summary-card"><span>이번 달 기록</span><b>{monthCount}</b><small>업무·일정</small></div>
        </section>

        <section className="journal-section">
          <div className="section-head">
            <div><h2>업무표</h2><p>완료 체크를 누르면 할 일 상태가 바로 바뀝니다.</p></div>
            <button className="copy-button" onClick={exportTsv} disabled={!visibleRows.length}><Clipboard size={16} /> 시트용 복사</button>
          </div>
          <div className="filters">
            <label className="search-box"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="업무·내용·비고 검색" /></label>
            <label className="select-filter"><CalendarDays size={16} /><select value={month} onChange={(event) => setMonth(event.target.value)}><option value="전체">전체 기간</option>{months.map((value) => <option key={value} value={value}>{value.replace("-", "년 ")}월</option>)}</select><ChevronDown size={15} /></label>
            <label className="select-filter"><Filter size={16} /><select value={category} onChange={(event) => setCategory(event.target.value)}><option>전체</option>{CATEGORIES.map((value) => <option key={value}>{value}</option>)}</select><ChevronDown size={15} /></label>
            <label className="select-filter"><FileText size={16} /><select value={kind} onChange={(event) => setKind(event.target.value)}><option>전체</option>{KINDS.map((value) => <option key={value}>{value}</option>)}</select><ChevronDown size={15} /></label>
          </div>

          {visibleRows.length ? (
            <div className="table-wrap">
              <table className="work-table">
                <thead><tr><th className="done-head">완료</th><th>날짜</th><th>종류</th><th>구분</th><th>업무이름 · 내용</th><th>시간</th><th>비고</th><th aria-label="편집"></th></tr></thead>
                <tbody>{visibleRows.map((row) => (
                  <tr key={row.date + row.id} className={row.done ? "row-done" : ""}>
                    <td className="done-cell"><input aria-label={row.workName + " 완료"} type="checkbox" checked={row.done} disabled={row.kind !== "할일"} onChange={() => void toggleDone(row.date, row.id)} /></td>
                    <td className="date-cell"><b>{row.date.slice(5).replace("-", ".")}</b><small>{weekday(row.date)}요일</small></td>
                    <td><span className={"kind-pill kind-" + row.kind.replace(/[()]/g, "")}>{row.kind}</span></td>
                    <td><span className="category-label">{row.category}</span></td>
                    <td className="detail-cell"><b>{row.workName}</b>{row.content && <p>{row.content}</p>}</td>
                    <td className="time-cell">{row.time || "—"}</td>
                    <td className="memo-cell" title={row.memo}>{row.memo || "—"}</td>
                    <td className="row-actions"><button aria-label="업무 수정" onClick={() => startEdit(row.date, row)}><span>수정</span></button><button aria-label="업무 삭제" onClick={() => void removeEntry(row.date, row.id)}><Trash2 size={15} /></button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : (
            <div className="empty-work"><span><FileText size={23} /></span><b>표시할 업무가 없어요.</b><p>업무를 추가하거나 기간·검색 조건을 바꿔 보세요.</p><button className="primary-button" onClick={() => createEntry()}><Plus size={17} /> 첫 업무 기록</button></div>
          )}
          <div className="table-foot"><span>{visibleRows.length}개 표시</span><span>업무표에서 비고도 함께 확인할 수 있어요.</span></div>
        </section>

        <section className="journal-section notes-section">
          <div className="section-head">
            <div><h2>일지·참고 메모</h2><p>업무표 한 줄로 담기 어려운 기록을 날짜별로 남깁니다.</p></div>
            <button className="outline-button compact" onClick={() => openJournal()}><Plus size={16} /> 메모 작성</button>
          </div>
          {journalDays.length ? (
            <div className="note-list">{journalDays.slice(0, 12).map(([date, day]) => (
              <button key={date} className="note-card" onClick={() => openJournal(date)}>
                <span className="note-date">{date}<small>{weekday(date)}요일</small></span>
                <span className="note-preview">{day.journal}</span>
                <span className="note-open">열기</span>
              </button>
            ))}</div>
          ) : (
            <div className="note-empty"><StickyNote size={20} /><span>아직 일지 메모가 없습니다. 회의 내용이나 참고할 일을 적어 보세요.</span></div>
          )}
        </section>

        <footer className="work-footer">
          <span>기록 저장 위치: {connected}</span>
          <span>인터넷 연결·동기화 상태는 위쪽 표시를 확인하세요.</span>
        </footer>
      </main>

      {showHelp && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowHelp(false); }}>
          <section className="edit-modal help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title">
            <div className="modal-head"><div><span className="modal-kicker">처음 사용하실 때</span><h2 id="help-title">업무기록 사용 방법</h2></div><button className="close-button" aria-label="닫기" onClick={() => setShowHelp(false)}><X size={19} /></button></div>
            <ol className="help-steps">
              <li><b>업무 추가</b><span>날짜와 종류, 구분을 고르고 업무이름·내용·시간을 적은 뒤 저장합니다. 종류는 한일, 할일, 일정, 메모(전송x) 중에서 선택하세요.</span></li>
              <li><b>완료 체크</b><span>할 일이 끝나면 업무표의 체크 칸을 누르세요. 완료 표시와 상태가 함께 바뀝니다. 한일은 저장할 때 완료로 기록됩니다.</span></li>
              <li><b>비고와 일지</b><span>업무에 딸린 참고사항은 해당 업무의 비고에 적고, 회의 내용처럼 긴 기록은 위쪽의 일지·메모 버튼으로 날짜별 저장합니다.</span></li>
              <li><b>찾아보기</b><span>업무표에서 기간·구분·종류를 고르거나 검색어를 입력해 기록을 찾습니다. 수정과 삭제는 각 행 오른쪽 버튼을 이용하세요.</span></li>
              <li><b>구글시트에 붙여넣기</b><span>시트용 복사를 누르면 현재 필터에 보이는 업무가 복사됩니다. 업무기록 시트의 기존 자료 아래 빈 행에 붙여넣으세요. 시트와 실시간으로 연결되지는 않습니다.</span></li>
              <li><b>기기 간 기록 동기화</b><span>Google 로그인 후에는 같은 계정으로 다른 기기에서도 기록을 볼 수 있습니다. 로그인하지 않은 기록은 이 브라우저에 저장됩니다.</span></li>
            </ol>
            <div className="modal-actions"><button className="primary-button" onClick={() => setShowHelp(false)}>확인</button></div>
          </section>
        </div>
      )}
      {editor && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditor(null); }}>
          <section className="edit-modal" role="dialog" aria-modal="true" aria-labelledby="entry-title">
            <div className="modal-head"><div><span className="modal-kicker">업무 기록</span><h2 id="entry-title">{logs[editor.date]?.entries.some((item) => item.id === editor.entry.id) ? "업무 수정" : "새 업무 추가"}</h2></div><button className="close-button" aria-label="닫기" onClick={() => setEditor(null)}><X size={19} /></button></div>
            <div className="form-grid">
              <label>날짜<input type="date" value={editor.date} disabled={!editor.isNew} onChange={(event) => setEditor({ ...editor, date: event.target.value })} /></label>
              <label>종류<select value={editor.entry.kind} onChange={(event) => { const value = event.target.value as Kind; setEditor({ ...editor, entry: { ...editor.entry, kind: value, done: value === "한일" ? true : value === "할일" ? false : editor.entry.done, status: value === "한일" ? "완료" : value === "할일" ? "진행중" : "" } }); }}>{KINDS.map((value) => <option key={value}>{value}</option>)}</select></label>
              <label>구분<select value={editor.entry.category} onChange={(event) => setEditor({ ...editor, entry: { ...editor.entry, category: event.target.value } })}>{CATEGORIES.map((value) => <option key={value}>{value}</option>)}</select></label>
              <label>시간<input value={editor.entry.time} onChange={(event) => setEditor({ ...editor, entry: { ...editor.entry, time: event.target.value } })} placeholder="예: 13:00~14:00" /></label>
              <label className="full-field">업무이름<input autoFocus value={editor.entry.workName} onChange={(event) => setEditor({ ...editor, entry: { ...editor.entry, workName: event.target.value } })} placeholder="예: 과탐 주제 협의" /></label>
              <label className="full-field">내용<textarea value={editor.entry.content} onChange={(event) => setEditor({ ...editor, entry: { ...editor.entry, content: event.target.value } })} rows={3} placeholder="무엇을 했는지, 누구와 무엇을 준비할지 적어 주세요." /></label>
              <label className="full-field">비고<textarea value={editor.entry.memo} onChange={(event) => setEditor({ ...editor, entry: { ...editor.entry, memo: event.target.value } })} rows={3} placeholder="긴 일지, 참고사항, 회의 기록을 적을 수 있어요." /></label>
              {editor.entry.kind === "할일" && <label className="full-field check-form"><input type="checkbox" checked={editor.entry.done} onChange={(event) => setEditor({ ...editor, entry: { ...editor.entry, done: event.target.checked, status: event.target.checked ? "완료" : "진행중" } })} /> 완료한 업무</label>}
            </div>
            <div className="modal-actions"><button className="outline-button" onClick={() => setEditor(null)}>취소</button><button className="primary-button" disabled={saving || !editor.entry.workName.trim()} onClick={() => void saveEntry()}>{saving ? "저장 중…" : "저장"}</button></div>
          </section>
        </div>
      )}

      {journalDate && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setJournalDate(null); }}>
          <section className="edit-modal journal-modal" role="dialog" aria-modal="true" aria-labelledby="journal-title">
            <div className="modal-head"><div><span className="modal-kicker">{journalDate} · {weekday(journalDate)}요일</span><h2 id="journal-title">일지·참고 메모</h2></div><button className="close-button" aria-label="닫기" onClick={() => setJournalDate(null)}><X size={19} /></button></div>
            <label className="journal-label">오늘 기억할 내용<textarea autoFocus rows={12} maxLength={9000} value={journalDraft} onChange={(event) => setJournalDraft(event.target.value)} placeholder={"회의 내용, 결정 사항, 일지, 참고할 내용을 자유롭게 적어 보세요.\n\n업무표의 비고와 같은 날짜로 저장됩니다."} /></label>
            <div className="journal-count">{journalDraft.length.toLocaleString()} / 9,000</div>
            <div className="modal-actions"><button className="outline-button" onClick={() => setJournalDate(null)}>취소</button><button className="primary-button" disabled={saving} onClick={() => void saveJournal()}>{saving ? "저장 중…" : "메모 저장"}</button></div>
          </section>
        </div>
      )}
      {notice && <div className="notice-toast" role="status">{notice}<button aria-label="알림 닫기" onClick={() => setNotice("")}><X size={15} /></button></div>}
    </div>
  );
}
