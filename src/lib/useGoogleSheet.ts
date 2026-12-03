import { useCallback, useEffect, useState } from "react";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { firebase } from "./firebase";

const SPREADSHEET_ID = "1k7GlEo6P7_U4N3RIN2ikWB7hmfprRCbkoXq9TcgZkVA";
const TAB = "업무기록";
const TOKEN_KEY = "teacher-studio:sheet-access-token";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";

type Kind = "한일" | "할일" | "일정" | "메모(전송x)";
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
  calendar?: string;
};
type DayLog = { marker: "ocean-work-log-v1"; journal: string; entries: Entry[] };
type SheetRow = Entry & { date: string; calendar: string; rowNumber: number };
type GoogleValues = { values?: (string | number | boolean | null)[][] };

function dateKey(raw: unknown) {
  const text = String(raw ?? "").trim();
  const match = text.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  if (!match) return "";
  return match[1] + "-" + String(Number(match[2])).padStart(2, "0") + "-" + String(Number(match[3])).padStart(2, "0");
}
function text(value: unknown) {
  return value == null ? "" : String(value);
}
function isDone(value: unknown) {
  return value === true || String(value).toUpperCase() === "TRUE";
}
function rowsToNotes(rows: SheetRow[]) {
  const grouped: Record<string, Entry[]> = {};
  for (const row of rows) (grouped[row.date] ||= []).push({
    id: row.id,
    kind: row.kind,
    category: row.category,
    workName: row.workName,
    content: row.content,
    time: row.time,
    status: row.status,
    done: row.done,
    memo: row.memo,
    calendar: row.calendar,
  });
  const notes: Record<string, string> = {};
  for (const [date, entries] of Object.entries(grouped)) {
    const journal = entries.find((entry) => entry.kind === "메모(전송x)" && entry.workName === "일지·참고 메모")?.memo || "";
    notes[date] = JSON.stringify({ marker: "ocean-work-log-v1", journal, entries } satisfies DayLog);
  }
  return notes;
}
function parseSheetRows(values: (string | number | boolean | null)[][]) {
  const rows: SheetRow[] = [];
  values.slice(1).forEach((row, index) => {
    const date = dateKey(row[0]);
    const workName = text(row[4]).trim();
    if (!date || !workName) return;
    const rawKind = text(row[2]);
    const kind: Kind = ["한일", "할일", "일정", "메모(전송x)"].includes(rawKind) ? rawKind as Kind : "메모(전송x)";
    rows.push({
      id: String(index + 2),
      rowNumber: index + 2,
      date,
      kind,
      category: text(row[3]),
      workName,
      done: isDone(row[5]),
      content: text(row[6]),
      time: text(row[7]),
      status: text(row[8]),
      calendar: text(row[9]),
      memo: text(row[10]),
    });
  });
  return rows;
}
function apiUrl(range: string, action = "", query = "") {
  return "https://sheets.googleapis.com/v4/spreadsheets/" + SPREADSHEET_ID + "/values/" + encodeURIComponent(range) + action + query;
}
async function sheetsRequest<T>(token: string, url: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: "Bearer " + token,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    let message = "";
    try {
      const result = await response.json();
      message = result?.error?.message || "";
    } catch { /* Keep the simple status message. */ }
    if (response.status === 401) throw Error("Google 연결이 만료되었습니다. 다시 로그인해 주세요.");
    if (response.status === 403) throw Error("시트 접근이 거부되었습니다. Google Sheets API 사용 설정과 시트 접근 권한을 확인해 주세요. " + message);
    throw Error(message || "구글시트 요청에 실패했습니다. (" + response.status + ")");
  }
  if (response.status === 204) return {} as T;
  return await response.json() as T;
}
async function loadRows(token: string) {
  const result = await sheetsRequest<GoogleValues>(token, apiUrl("'" + TAB + "'!A1:K"));
  return parseSheetRows(result.values || []);
}
function dayFromRaw(raw: string): DayLog {
  try {
    const value = JSON.parse(raw) as Partial<DayLog>;
    if (value.marker === "ocean-work-log-v1" && Array.isArray(value.entries))
      return {
        marker: "ocean-work-log-v1",
        journal: typeof value.journal === "string" ? value.journal : "",
        entries: value.entries as Entry[],
      };
  } catch { /* Invalid payload; do not write it. */ }
  throw Error("업무 기록 형식을 읽지 못했습니다. 화면을 새로고침한 뒤 다시 시도해 주세요.");
}
function rowValues(date: string, entry: Entry) {
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][new Date(date + "T12:00:00").getDay()];
  return [date, weekday, entry.kind, entry.category, entry.workName, entry.done, entry.content, entry.time, entry.status];
}
function newRowValues(date: string, entry: Entry) {
  return [...rowValues(date, entry), "", entry.memo];
}

export function useGoogleSheet() {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState("");
  const [rows, setRows] = useState<SheetRow[]>([]);
  const [checking, setChecking] = useState(!!firebase);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const ready = !!user && !!token && !loading && !error;

  useEffect(() => {
    if (!firebase) {
      setChecking(false);
      setError("Google 연결을 초기화하지 못했습니다.");
      return;
    }
    return onAuthStateChanged(firebase.auth, (next) => {
      setUser(next);
      setChecking(false);
      const savedToken = sessionStorage.getItem(TOKEN_KEY) || "";
      if (next && savedToken) {
        setToken(savedToken);
        void (async () => {
          setLoading(true);
          try {
            setRows(await loadRows(savedToken));
            setError("");
          } catch (e) {
            setError(e instanceof Error ? e.message : "업무기록 시트를 읽지 못했습니다.");
          } finally {
            setLoading(false);
          }
        })();
      } else {
        setToken("");
        setRows([]);
      }
    }, () => {
      setChecking(false);
      setError("Google 로그인 상태를 확인하지 못했습니다.");
    });
  }, []);

  const refresh = useCallback(async () => {
    if (!token) return false;
    setLoading(true);
    setError("");
    setMessage("");
    try {
      setRows(await loadRows(token));
      setMessage("업무기록 시트를 새로 불러왔습니다.");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "업무기록 시트를 읽지 못했습니다.");
      return false;
    } finally {
      setLoading(false);
    }
  }, [token]);

  async function login() {
    if (!firebase) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const provider = new GoogleAuthProvider();
      provider.addScope(SCOPE);
      provider.setCustomParameters({ prompt: "consent select_account" });
      const result = await signInWithPopup(firebase.auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) throw Error("Google Sheets 권한을 받지 못했습니다.");
      sessionStorage.setItem(TOKEN_KEY, credential.accessToken);
      setUser(result.user);
      setToken(credential.accessToken);
      setLoading(true);
      setRows(await loadRows(credential.accessToken));
      setMessage("업무기록 시트에 연결했습니다.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Google Sheets 연결에 실패했습니다.");
    } finally {
      setLoading(false);
      setBusy(false);
    }
  }
  async function logout() {
    if (!firebase) return;
    setBusy(true);
    try {
      sessionStorage.removeItem(TOKEN_KEY);
      setToken("");
      setRows([]);
      await signOut(firebase.auth);
    } catch {
      setError("로그아웃하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  async function save(date: string, raw: string) {
    if (!token || busy) {
      setError("먼저 Google 로그인으로 업무기록 시트에 연결해 주세요.");
      return false;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const day = dayFromRaw(raw);
      const existing = rows.filter((row) => row.date === date);
      const desiredIds = new Set(day.entries.map((entry) => entry.id));
      for (const row of existing) {
        if (desiredIds.has(row.id)) continue;
        await sheetsRequest(token, apiUrl("'" + TAB + "'!A" + row.rowNumber + ":K" + row.rowNumber, ":clear"), "POST", {});
      }
      for (const entry of day.entries) {
        const rowNumber = Number(entry.id);
        const current = existing.find((row) => row.rowNumber === rowNumber);
        if (current) {
          await sheetsRequest(token, apiUrl("'" + TAB + "'!A" + rowNumber + ":I" + rowNumber, "", "?valueInputOption=USER_ENTERED"), "PUT", { values: [rowValues(date, entry)] });
          await sheetsRequest(token, apiUrl("'" + TAB + "'!K" + rowNumber, "", "?valueInputOption=USER_ENTERED"), "PUT", { values: [[entry.memo]] });
        } else {
          await sheetsRequest(token, apiUrl("'" + TAB + "'!A:K", ":append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS"), "POST", { values: [newRowValues(date, entry)] });
        }
      }
      setRows(await loadRows(token));
      setMessage("업무기록 시트에 저장했습니다.");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "업무기록 시트에 저장하지 못했습니다.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  const notes = rowsToNotes(rows);
  return { user, checking, loading, busy, ready, rows, notes, error, message, login, logout, refresh, save };
}