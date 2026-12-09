import { BRANCH, DATA_PATH, OWNER, REPO, validatePortfolio } from "./data";
import type { PortfolioData } from "./types";

const API = `https://api.github.com/repos/${OWNER}/${REPO}/contents/`;
export const TOKEN_KEY = "teacher-studio:portfolio-token";

function headers(token: string) {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

function toBase64Utf8(text: string) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64Utf8(b64: string) {
  const binary = atob(b64.replace(/\n/g, ""));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

async function explain(res: Response) {
  if (res.status === 401) return "토큰이 올바르지 않거나 만료되었습니다. 새 토큰을 입력해 주세요.";
  if (res.status === 403 || res.status === 404)
    return "이 토큰으로는 teacher-studio 저장소에 쓸 수 없습니다. 토큰의 저장소 선택과 Contents 읽기·쓰기 권한을 확인해 주세요.";
  if (res.status === 409) return "다른 곳에서 먼저 수정되었습니다. 새로고침 후 다시 저장해 주세요.";
  return `GitHub 요청 실패 (HTTP ${res.status})`;
}

export async function readRemote(token: string): Promise<{ data: PortfolioData; sha: string }> {
  const res = await fetch(`${API}${DATA_PATH}?ref=${BRANCH}&t=${Date.now()}`, { headers: headers(token), cache: "no-store" });
  if (!res.ok) throw Error(await explain(res));
  const body = (await res.json()) as { content: string; sha: string };
  return { data: validatePortfolio(JSON.parse(fromBase64Utf8(body.content))), sha: body.sha };
}

export async function writeRemote(token: string, data: PortfolioData, sha: string, message: string) {
  const res = await fetch(`${API}${DATA_PATH}`, {
    method: "PUT",
    headers: headers(token),
    body: JSON.stringify({
      message,
      content: toBase64Utf8(JSON.stringify(data, null, 2) + "\n"),
      sha,
      branch: BRANCH,
    }),
  });
  if (!res.ok) throw Error(await explain(res));
  const body = (await res.json()) as { content: { sha: string } };
  return body.content.sha;
}

/** Uploads (or replaces) a binary file, e.g. a screenshot, given as base64. */
export async function uploadFile(token: string, path: string, base64: string, message: string) {
  let sha: string | undefined;
  const existing = await fetch(`${API}${path}?ref=${BRANCH}`, { headers: headers(token), cache: "no-store" });
  if (existing.ok) sha = ((await existing.json()) as { sha: string }).sha;
  const res = await fetch(`${API}${path}`, {
    method: "PUT",
    headers: headers(token),
    body: JSON.stringify({ message, content: base64, branch: BRANCH, ...(sha ? { sha } : {}) }),
  });
  if (!res.ok) throw Error(await explain(res));
}

/** Shrinks a picked image to at most 1280px wide and returns JPEG base64 (no data: prefix). */
export async function imageFileToBase64(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(Error("이미지를 읽을 수 없습니다."));
      el.src = url;
    });
    const scale = Math.min(1, 1280 / img.naturalWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
  } finally {
    URL.revokeObjectURL(url);
  }
}
