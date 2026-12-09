/**
 * 지연샘의 웹앱 갤러리 저장소 (Google Apps Script)
 *
 * 갤러리 목록을 이 스크립트에 저장해요. 관리 페이지는 아래 관리자 비밀번호만 있으면 저장할 수 있어요.
 * 비밀번호는 이 스크립트 안에만 있고, 공개 웹사이트 코드에는 들어가지 않아요.
 *
 * 설치: script.google.com → 새 프로젝트 → 이 내용을 통째로 붙여 넣기 → 저장
 *       → 배포 → 새 배포 → 유형: 웹 앱 → 실행: 나 / 액세스: 모든 사용자 → 배포 → 웹 앱 URL 복사
 */
const ADMIN_PASSWORD = '0115'; // 관리자 비밀번호. 바꾸면 '배포 관리'에서 새 버전으로 다시 배포하세요.

const CHUNK = 2500;          // 저장 칸 하나에 넣는 글자 수 (Script Properties 한 칸은 9KB까지)
const MAX_FAILS = 5;         // 비밀번호를 이만큼 틀리면
const LOCK_SECONDS = 600;    // 10분 동안 잠가요

function doGet() {
  const data = readData();
  return out({ ok: true, data: data ? publicView(data) : null });
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return out({ ok: false, error: 'bad_request' });
  }
  const cache = CacheService.getScriptCache();
  if (cache.get('locked')) return out({ ok: false, error: 'locked' });
  if (String(body.password || '') !== ADMIN_PASSWORD) {
    const fails = Number(cache.get('fails') || 0) + 1;
    cache.put('fails', String(fails), LOCK_SECONDS);
    if (fails >= MAX_FAILS) cache.put('locked', '1', LOCK_SECONDS);
    return out({ ok: false, error: 'wrong_password' });
  }
  cache.remove('fails');

  if (body.action === 'check') return out({ ok: true });
  if (body.action === 'load') return out({ ok: true, data: readData() });
  if (body.action === 'save') {
    const data = body.data;
    if (!data || data.version !== 1 || !Array.isArray(data.apps)) return out({ ok: false, error: 'bad_data' });
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      writeData(JSON.stringify(data));
    } finally {
      lock.releaseLock();
    }
    return out({ ok: true });
  }
  return out({ ok: false, error: 'bad_request' });
}

/** 공개 화면에는 선생님 메모(note)를 빼고 보내요. */
function publicView(data) {
  data.apps = (data.apps || []).map(function (a) {
    const copy = Object.assign({}, a);
    delete copy.note;
    return copy;
  });
  return data;
}

function readData() {
  const props = PropertiesService.getScriptProperties();
  const count = Number(props.getProperty('count') || 0);
  if (!count) return null;
  let text = '';
  for (let i = 0; i < count; i++) text += props.getProperty('part' + i) || '';
  return JSON.parse(text);
}

function writeData(text) {
  const props = PropertiesService.getScriptProperties();
  const old = Number(props.getProperty('count') || 0);
  const parts = {};
  let n = 0;
  for (let i = 0; i < text.length; i += CHUNK) parts['part' + n++] = text.slice(i, i + CHUNK);
  parts.count = String(n);
  props.setProperties(parts);
  for (let i = n; i < old; i++) props.deleteProperty('part' + i);
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
