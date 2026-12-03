import { useMemo, useState } from "react";
import {
  CalendarDays,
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

const CATEGORIES = ["����", "����", "��ȹ", "��������1", "��������2", "����", "��Ÿ����", "����"] as const;
const KINDS = ["����", "����", "����", "�޸�(����x)"] as const;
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
  return ["��", "��", "ȭ", "��", "��", "��", "��"][d.getDay()];
}
function newId() {
  return globalThis.crypto?.randomUUID?.() || "item-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
}
function blankEntry(date: string): Entry {
  return { id: newId(), kind: "����", category: "����", workName: "", content: "", time: "", status: "������", done: false, memo: "" };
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
  const [category, setCategory] = useState("��ü");
  const [kind, setKind] = useState("��ü");
  const [query, setQuery] = useState("");
  const [editor, setEditor] = useState<{ date: string; entry: Entry } | null>(null);
  const [journalDate, setJournalDate] = useState<string | null>(null);
  const [journalDraft, setJournalDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  const daySource = sync.user && sync.ready ? sync.notes : (data.dailyNotes || {});
  const logs = useMemo(() => Object.fromEntries(
    Object.entries(daySource).map(([date, raw]) => [date, parseDay(raw)])
  ) as Record<string, DayLog>, [daySource]);
  const allRows = Object.entries(logs).flatMap(([date, day]) =>
    day.entries.map((entry) => ({ ...entry, date }))
  ).sort((a, b) => b.date.localeCompare(a.date) || a.workName.localeCompare(b.workName, "ko"));
  const months = Array.from(new Set([dateKey().slice(0, 7), ...allRows.map((row) => row.date.slice(0, 7))])).sort().reverse();
  const visibleRows = allRows.filter((row) =>
    (month === "��ü" || row.date.startsWith(month)) &&
    (category === "��ü" || row.category === category) &&
    (kind === "��ü" || row.kind === kind) &&
    (!query || [row.workName, row.content, row.memo, row.category].join(" ").toLowerCase().includes(query.toLowerCase()))
  );
  const todayRows = allRows.filter((row) => row.date === dateKey());
  const openCount = allRows.filter((row) => row.kind === "����" && !row.done).length;
  const monthCount = allRows.filter((row) => row.date.startsWith(dateKey().slice(0, 7))).length;

  async function saveDay(date: string, day: DayLog) {
    const packed = packDay(day);
    if (packed.length > 9500) {
      setNotice("�Ϸ� ����� �ʹ� ��ϴ�. ����� ���� ������ ������ ������ �ּ���.");
      return false;
    }
    if (sync.user) {
      const ok = await sync.save(date, packed);
      if (ok) setNotice("����� �����߽��ϴ�.");
      return ok;
    }
    try {
      const next = { ...data, dailyNotes: { ...(data.dailyNotes || {}), [date]: packed } };
      localRepository.save(next);
      setData(next);
      setNotice("�� �������� �����߽��ϴ�.");
      return true;
    } catch {
      setNotice("�������� ���߽��ϴ�. �Է� ������ �״�� ���� �ֽ��ϴ�.");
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
      status: row.done ? "������" : "�Ϸ�",
    });
    await saveDay(date, { ...day, entries: next });
  }
  async function removeEntry(date: string, id: string) {
    if (!confirm("�� ���� ����� �����ұ��?")) return;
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
      () => setNotice("���� ����� ��Ʈ�� �ٿ����� �� �ֵ��� �����߽��ϴ�."),
      () => setNotice("���� ������ �����ϴ�. ������ �ּ�â�� ���� ������ Ȯ���� �ּ���."),
    );
  }
  function createEntry(date = dateKey()) {
    setEditor({ date, entry: blankEntry(date) });
  }
  function startEdit(date: string, entry: Entry) {
    setEditor({ date, entry: { ...entry } });
  }
  const connected = sync.user ? (sync.ready ? "Google ������ ����ȭ��" : "�¶��� ���� Ȯ�� ��") : "�� �������� ����";
  const journalDays = Object.entries(logs).filter(([, day]) => day.journal.trim()).sort(([a], [b]) => b.localeCompare(a));

  return (
    <div className="work-app">
      <header className="work-topbar">
        <a className="work-brand" href="#/">
          <span className="brand-mark"><CheckCircle2 size={20} /></span>
          <span>������ �������<small>������ �޸� �Ѱ���</small></span>
        </a>
        <div className="top-actions">
          <span className="save-state"><i />{connected}</span>
          {sync.configured && !sync.checking && (
            sync.user ? (
              <>
                <button className="quiet-button" onClick={() => void sync.importDevice(data.dailyNotes || {})} disabled={!sync.ready || sync.busy}>
                  <Clipboard size={16} /> ��� ��� �ű��
                </button>
                <button className="quiet-button" onClick={() => void sync.logout()} disabled={sync.busy}>
                  <LogOut size={16} /> �α׾ƿ�
                </button>
              </>
            ) : (
              <button className="quiet-button" onClick={() => void sync.login()} disabled={sync.busy}>
                <LogIn size={16} /> Google �α���
              </button>
            )
          )}
        </div>
      </header>

      <main className="work-main">
        <section className="work-hero">
          <div>
            <p className="eyebrow"><CalendarDays size={15} /> {new Date().getFullYear()}�� {new Date().getMonth() + 1}�� {new Date().getDate()}�� ({weekday(dateKey())})</p>
            <h1>���� ������ ����ϰ�,<br className="mobile-break" /> �ʿ��� �޸� ��Ƶμ���.</h1>
            <p className="hero-sub">���� ��, �� ��, ����, ���� �޸� ��¥���� �����մϴ�.</p>
          </div>
          <div className="hero-actions">
            <button className="primary-button" onClick={() => createEntry()}><Plus size={18} /> ���� �߰�</button>
            <button className="outline-button" onClick={() => openJournal()}><StickyNote size={17} /> �������޸�</button>
          </div>
        </section>

        {(sync.error || sync.message) && (
          <div className={sync.error ? "sync-message error-message" : "sync-message"} role={sync.error ? "alert" : "status"}>
            {sync.error || sync.message}
          </div>
        )}

        <section className="summary-grid" aria-label="���� ���">
          <div className="summary-card"><span>���� ���</span><b>{todayRows.length}</b><small>����������</small></div>
          <div className="summary-card"><span>���� �� ��</span><b>{openCount}</b><small>��ü ��� ����</small></div>
          <div className="summary-card"><span>�̹� �� ���</span><b>{monthCount}</b><small>����������</small></div>
        </section>

        <section className="journal-section">
          <div className="section-head">
            <div><h2>����ǥ</h2><p>�Ϸ� üũ�� ������ �� �� ���°� �ٷ� �ٲ�ϴ�.</p></div>
            <button className="copy-button" onClick={exportTsv} disabled={!visibleRows.length}><Clipboard size={16} /> ��Ʈ�� ����</button>
          </div>
          <div className="filters">
            <label className="search-box"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="���������롤��� �˻�" /></label>
            <label className="select-filter"><CalendarDays size={16} /><select value={month} onChange={(event) => setMonth(event.target.value)}><option value="��ü">��ü �Ⱓ</option>{months.map((value) => <option key={value} value={value}>{value.replace("-", "�� ")}��</option>)}</select><ChevronDown size={15} /></label>
            <label className="select-filter"><Filter size={16} /><select value={category} onChange={(event) => setCategory(event.target.value)}><option>��ü</option>{CATEGORIES.map((value) => <option key={value}>{value}</option>)}</select><ChevronDown size={15} /></label>
            <label className="select-filter"><FileText size={16} /><select value={kind} onChange={(event) => setKind(event.target.value)}><option>��ü</option>{KINDS.map((value) => <option key={value}>{value}</option>)}</select><ChevronDown size={15} /></label>
          </div>

          {visibleRows.length ? (
            <div className="table-wrap">
              <table className="work-table">
                <thead><tr><th className="done-head">�Ϸ�</th><th>��¥</th><th>����</th><th>����</th><th>�����̸� �� ����</th><th>�ð�</th><th>���</th><th aria-label="����"></th></tr></thead>
                <tbody>{visibleRows.map((row) => (
                  <tr key={row.date + row.id} className={row.done ? "row-done" : ""}>
                    <td className="done-cell"><input aria-label={row.workName + " �Ϸ�"} type="checkbox" checked={row.done} disabled={row.kind !== "����"} onChange={() => void toggleDone(row.date, row.id)} /></td>
                    <td className="date-cell"><b>{row.date.slice(5).replace("-", ".")}</b><small>{weekday(row.date)}����</small></td>
                    <td><span className={"kind-pill kind-" + row.kind.replace(/[()]/g, "")}>{row.kind}</span></td>
                    <td><span className="category-label">{row.category}</span></td>
                    <td className="detail-cell"><b>{row.workName}</b>{row.content && <p>{row.content}</p>}</td>
                    <td className="time-cell">{row.time || "?"}</td>
                    <td className="memo-cell" title={row.memo}>{row.memo || "?"}</td>
                    <td className="row-actions"><button aria-label="���� ����" onClick={() => startEdit(row.date, row)}><span>����</span></button><button aria-label="���� ����" onClick={() => void removeEntry(row.date, row.id)}><Trash2 size={15} /></button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : (
            <div className="empty-work"><span><FileText size={23} /></span><b>ǥ���� ������ �����.</b><p>������ �߰��ϰų� �Ⱓ���˻� ������ �ٲ� ������.</p><button className="primary-button" onClick={() => createEntry()}><Plus size={17} /> ù ���� ���</button></div>
          )}
          <div className="table-foot"><span>{visibleRows.length}�� ǥ��</span><span>����ǥ���� ����� �Բ� Ȯ���� �� �־��.</span></div>
        </section>

        <section className="journal-section notes-section">
          <div className="section-head">
            <div><h2>���������� �޸�</h2><p>����ǥ �� �ٷ� ��� ����� ����� ��¥���� ����ϴ�.</p></div>
            <button className="outline-button compact" onClick={() => openJournal()}><Plus size={16} /> �޸� �ۼ�</button>
          </div>
          {journalDays.length ? (
            <div className="note-list">{journalDays.slice(0, 12).map(([date, day]) => (
              <button key={date} className="note-card" onClick={() => openJournal(date)}>
                <span className="note-date">{date}<small>{weekday(date)}����</small></span>
                <span className="note-preview">{day.journal}</span>
                <span className="note-open">����</span>
              </button>
            ))}</div>
          ) : (
            <div className="note-empty"><StickyNote size={20} /><span>���� ���� �޸� �����ϴ�. ȸ�� �����̳� ������ ���� ���� ������.</span></div>
          )}
        </section>

        <footer className="work-footer">
          <span>��� ���� ��ġ: {connected}</span>
          <span>���ͳ� ���ᡤ����ȭ ���´� ���� ǥ�ø� Ȯ���ϼ���.</span>
        </footer>
      </main>

      {editor && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditor(null); }}>
          <section className="edit-modal" role="dialog" aria-modal="true" aria-labelledby="entry-title">
            <div className="modal-head"><div><span className="modal-kicker">���� ���</span><h2 id="entry-title">{logs[editor.date]?.entries.some((item) => item.id === editor.entry.id) ? "���� ����" : "�� ���� �߰�"}</h2></div><button className="close-button" aria-label="�ݱ�" onClick={() => setEditor(null)}><X size={19} /></button></div>
            <div className="form-grid">
              <label>��¥<input type="date" value={editor.date} onChange={(event) => setEditor({ ...editor, date: event.target.value })} /></label>
              <label>����<select value={editor.entry.kind} onChange={(event) => { const value = event.target.value as Kind; setEditor({ ...editor, entry: { ...editor.entry, kind: value, done: value === "����" ? true : value === "����" ? false : editor.entry.done, status: value === "����" ? "�Ϸ�" : value === "����" ? "������" : "" } }); }}>{KINDS.map((value) => <option key={value}>{value}</option>)}</select></label>
              <label>����<select value={editor.entry.category} onChange={(event) => setEditor({ ...editor, entry: { ...editor.entry, category: event.target.value } })}>{CATEGORIES.map((value) => <option key={value}>{value}</option>)}</select></label>
              <label>�ð�<input value={editor.entry.time} onChange={(event) => setEditor({ ...editor, entry: { ...editor.entry, time: event.target.value } })} placeholder="��: 13:00~14:00" /></label>
              <label className="full-field">�����̸�<input autoFocus value={editor.entry.workName} onChange={(event) => setEditor({ ...editor, entry: { ...editor.entry, workName: event.target.value } })} placeholder="��: ��Ž ���� ����" /></label>
              <label className="full-field">����<textarea value={editor.entry.content} onChange={(event) => setEditor({ ...editor, entry: { ...editor.entry, content: event.target.value } })} rows={3} placeholder="������ �ߴ���, ������ ������ �غ����� ���� �ּ���." /></label>
              <label className="full-field">���<textarea value={editor.entry.memo} onChange={(event) => setEditor({ ...editor, entry: { ...editor.entry, memo: event.target.value } })} rows={3} placeholder="�� ����, ��������, ȸ�� ����� ���� �� �־��." /></label>
              {editor.entry.kind === "����" && <label className="full-field check-form"><input type="checkbox" checked={editor.entry.done} onChange={(event) => setEditor({ ...editor, entry: { ...editor.entry, done: event.target.checked, status: event.target.checked ? "�Ϸ�" : "������" } })} /> �Ϸ��� ����</label>}
            </div>
            <div className="modal-actions"><button className="outline-button" onClick={() => setEditor(null)}>���</button><button className="primary-button" disabled={saving || !editor.entry.workName.trim()} onClick={() => void saveEntry()}>{saving ? "���� �ߡ�" : "����"}</button></div>
          </section>
        </div>
      )}

      {journalDate && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setJournalDate(null); }}>
          <section className="edit-modal journal-modal" role="dialog" aria-modal="true" aria-labelledby="journal-title">
            <div className="modal-head"><div><span className="modal-kicker">{journalDate} �� {weekday(journalDate)}����</span><h2 id="journal-title">���������� �޸�</h2></div><button className="close-button" aria-label="�ݱ�" onClick={() => setJournalDate(null)}><X size={19} /></button></div>
            <label className="journal-label">���� ����� ����<textarea autoFocus rows={12} maxLength={9000} value={journalDraft} onChange={(event) => setJournalDraft(event.target.value)} placeholder={"ȸ�� ����, ���� ����, ����, ������ ������ �����Ӱ� ���� ������.\n\n����ǥ�� ����� ���� ��¥�� ����˴ϴ�."} /></label>
            <div className="journal-count">{journalDraft.length.toLocaleString()} / 9,000</div>
            <div className="modal-actions"><button className="outline-button" onClick={() => setJournalDate(null)}>���</button><button className="primary-button" disabled={saving} onClick={() => void saveJournal()}>{saving ? "���� �ߡ�" : "�޸� ����"}</button></div>
          </section>
        </div>
      )}
      {notice && <div className="notice-toast" role="status">{notice}<button aria-label="�˸� �ݱ�" onClick={() => setNotice("")}><X size={15} /></button></div>}
    </div>
  );
}

