import type { PortfolioApp, PortfolioData } from "./types";

export const OWNER = "hongji33";
export const REPO = "teacher-studio";
export const BRANCH = "main";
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
    ...(typeof d.secretSalt === "string" && typeof d.secretCheck === "string" ? { secretSalt: d.secretSalt, secretCheck: d.secretCheck } : {}),
    categories: d.categories.filter((c) => typeof c === "string" && c.trim()),
    apps: apps.map((a, i) => ({
      ...a,
      repo: typeof a.repo === "string" && isHttpUrl(a.repo) ? a.repo : "",
      screenshot: typeof a.screenshot === "string" ? a.screenshot : "",
      guide: typeof a.guide === "string" ? a.guide : "",
      secret: typeof a.secret === "string" && a.secret ? a.secret : undefined,
      visible: a.visible !== false,
      order: Number.isFinite(a.order) ? a.order : i,
    })),
  };
}

/** Public page: newest copy from the repo first, the deployed copy as a fallback. */
export async function loadPortfolio(): Promise<PortfolioData> {
  const sources = [`${RAW_BASE}${DATA_PATH}?t=${Date.now()}`, "./portfolio.json"];
  let lastError: unknown;
  for (const src of sources) {
    try {
      const res = await fetch(src, { cache: "no-store" });
      if (!res.ok) throw Error(`HTTP ${res.status}`);
      return validatePortfolio(await res.json());
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : Error("포트폴리오를 불러오지 못했습니다.");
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
