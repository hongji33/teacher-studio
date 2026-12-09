import config from "./config.json";
import { validatePortfolio } from "./data";
import type { PortfolioData } from "./types";

/** Web app URL of the Google Apps Script that stores the gallery list (apps-script/Code.gs). */
export const API_URL: string = (config as { apiUrl?: string }).apiUrl?.trim() || "";

const MESSAGES: Record<string, string> = {
  wrong_password: "비밀번호가 맞지 않아요.",
  locked: "비밀번호를 여러 번 틀려서 10분 동안 잠겼어요. 잠시 뒤 다시 해 주세요.",
  bad_data: "저장할 내용이 올바르지 않아요.",
  bad_request: "요청이 올바르지 않아요.",
};

async function call(body: Record<string, unknown>) {
  let res: Response;
  try {
    // text/plain keeps this a simple request, which Apps Script accepts from other sites.
    res = await fetch(API_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) });
  } catch {
    throw Error("저장소(Apps Script)에 연결하지 못했어요. 인터넷 연결이나 웹 앱 주소를 확인해 주세요.");
  }
  const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; data?: unknown } | null;
  if (!json) throw Error("저장소 응답을 읽지 못했어요. 웹 앱 배포 설정(액세스: 모든 사용자)을 확인해 주세요.");
  if (!json.ok) throw Error(MESSAGES[json.error || ""] || `저장하지 못했어요 (${json.error || res.status})`);
  return json;
}

export async function checkPassword(password: string) {
  await call({ action: "check", password });
}

export async function adminLoad(password: string): Promise<PortfolioData | null> {
  const json = await call({ action: "load", password });
  return json.data ? validatePortfolio(json.data) : null;
}

export async function adminSave(password: string, data: PortfolioData) {
  await call({ action: "save", password, data });
}

/** Public list without teacher notes. Null when nothing has been saved there yet. */
export async function publicLoad(): Promise<PortfolioData | null> {
  if (!API_URL) return null;
  const res = await fetch(`${API_URL}?t=${Date.now()}`);
  const json = (await res.json()) as { ok?: boolean; data?: unknown };
  return json.ok && json.data ? validatePortfolio(json.data) : null;
}
