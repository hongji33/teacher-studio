import type { PortfolioApp, PortfolioData } from "./types";

export const OWNER = "hongji33";
export const REPO = "teacher-studio";
export const BRANCH = "main";
// Used by the older GitHub-token saving code (github.ts), kept so that file still builds.
export const DATA_PATH = "public/portfolio.json";
export const SHOT_DIR = "public/portfolio-shots";
const RAW_BASE = `https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}/`;

function isHttpUrl(value: string) {
  try {
    const u = new URL(value);
    return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password;
  } catch {
    return false;
  }
}

export function validatePortfolio(value: unknown): PortfolioData {
  const d = value as PortfolioData;
  if (!d || d.version !== 1 || !Array.isArray(d.apps) || !Array.isArray(d.categories))
    throw Error("포트폴리오 데이터 형식이 올바르지 않습니다.");
  const ids = new Set<string>();
  const apps = d.apps.filter((a): a is PortfolioApp => {
    const ok =
      !!a &&
      typeof a.id === "string" && !!a.id && !ids.has(a.id) &&
      typeof a.title === "string" && !!a.title.trim() &&
      typeof a.description === "string" &&
      typeof a.url === "string" && isHttpUrl(a.url) &&
      typeof a.category === "string";
    if (ok) ids.add(a.id);
    return ok;
  });
  return {
    version: 1,
    categories: d.categories.filter((c) => typeof c === "string" && c.trim()),
    apps: apps.map((a, i) => ({
      ...a,
      repo: typeof a.repo === "string" && isHttpUrl(a.repo) ? a.repo : "",
      screenshot: typeof a.screenshot === "string" ? a.screenshot : "",
      guide: typeof a.guide === "string" ? a.guide : "",
      note: typeof a.note === "string" && a.note ? a.note : undefined,
      visible: a.visible !== false,
      order: Number.isFinite(a.order) ? a.order : i,
    })),
  };
}

/** The list bundled with the site; used until the Apps Script store has a saved list. */
export async function loadBundled(): Promise<PortfolioData> {
  const res = await fetch("./portfolio.json", { cache: "no-store" });
  if (!res.ok) throw Error(`포트폴리오를 불러오지 못했어요 (HTTP ${res.status})`);
  return validatePortfolio(await res.json());
}

/** Image sources to try in order: an uploaded capture, then the capture taken at deploy time. */
export function shotCandidates(app: PortfolioApp) {
  const list: string[] = [];
  if (app.screenshot) list.push(isHttpUrl(app.screenshot) ? app.screenshot : RAW_BASE + app.screenshot.replace(/^\/+/, ""));
  if (/^[\w-]+$/.test(app.id)) list.push(`./portfolio-shots/${app.id}.jpg`);
  return list;
}

export function slugFromUrl(url: string) {
  try {
    const u = new URL(url);
    const part = u.pathname.split("/").filter(Boolean)[0] || u.hostname.split(".")[0];
    return part.replace(/[^a-zA-Z0-9_-]/g, "").replace(/^-+/, "") || "app";
  } catch {
    return "app";
  }
}

export type ParsedGuide = { audience: string; entry: string; passwords: string; steps: string[]; tips: string[] };

/** Guide text is one item per line. Lines may start with 대상:, 들어가기:, 비밀번호: or 팁:. Other lines are steps. */
export function parseGuide(text: string): ParsedGuide {
  const out: ParsedGuide = { audience: "", entry: "", passwords: "", steps: [], tips: [] };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(대상|들어가기|비밀번호|팁)\s*[:：]\s*(.*)$/);
    if (!m) out.steps.push(line);
    else if (m[1] === "대상") out.audience = m[2];
    else if (m[1] === "들어가기") out.entry = m[2];
    else if (m[1] === "비밀번호") out.passwords = m[2];
    else out.tips.push(m[2]);
  }
  return out;
}
