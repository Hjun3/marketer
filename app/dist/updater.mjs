// 앱 안 업데이트: GitHub 릴리스의 latest.json(서명 포함)을 확인하고, 서명·해시가 맞는 코드 묶음만 설치한다.
import { createHash, createPublicKey, verify, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, normalize, isAbsolute, sep } from "node:path";
import { gunzipSync } from "node:zlib";

// 릴리스 서명용 공개키(ed25519, SPKI DER을 base64로). 비어 있으면 업데이트 기능이 꺼진다.
export const UPDATE_PUBLIC_KEY = "MCowBQYDK2VwAyEAyhUtahT3tnyaDKJZoQ1JPoE0YasxUsQ9C//g5u5z7yE=";
const DEFAULT_FEED = "https://github.com/Hjun3/marketer/releases/latest/download/";
const ALLOWED_HOSTS = new Set(["github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com"]);
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

export function compareVersions(a, b) {
  const pa = String(a).split(".").map((n) => parseInt(n, 10) || 0), pb = String(b).split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
  return 0;
}
export const updateEnabled = () => !!UPDATE_PUBLIC_KEY && !process.env.SHOTPLAN_NO_UPDATE;
// 테스트용: 이 PC 안의 주소(127.0.0.1)만 바꿀 수 있다. 서명은 어느 경우든 확인한다.
const testFeed = () => /^http:\/\/127\.0\.0\.1:\d{2,5}\/$/.test(process.env.SHOTPLAN_UPDATE_FEED || "") ? process.env.SHOTPLAN_UPDATE_FEED : "";
async function download(url, max) {
  const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(12e4) });
  const final = new URL(r.url || url), local = testFeed() && final.origin === new URL(testFeed()).origin;
  if (!local && !(final.protocol === "https:" && ALLOWED_HOSTS.has(final.hostname))) throw new Error("허용되지 않은 업데이트 주소입니다.");
  if (!r.ok) throw new Error(`업데이트 서버 응답 오류 (${r.status})`);
  if (Number(r.headers.get("content-length") || 0) > max) throw new Error("업데이트 파일이 너무 큽니다.");
  const bytes = Buffer.from(await r.arrayBuffer());
  if (bytes.length > max) throw new Error("업데이트 파일이 너무 큽니다.");
  return bytes;
}
async function readCurrent(updatesDir) {
  try {
    const c = JSON.parse(await readFile(join(updatesDir, "current.json"), "utf8"));
    return { ...c, bad: Array.isArray(c.bad) ? c.bad.filter((v) => typeof v === "string").slice(-20) : [] };
  } catch {
    return { bad: [] };
  }
}
export function verifySignature(bytes, signatureBase64, publicKey = UPDATE_PUBLIC_KEY) {
  const key = createPublicKey({ key: Buffer.from(publicKey, "base64"), format: "der", type: "spki" });
  return verify(null, bytes, key, Buffer.from(String(signatureBase64).trim(), "base64"));
}
export async function checkUpdate(currentVersion, updatesDir = "") {
  if (!updateEnabled()) return null;
  const feed = testFeed() || DEFAULT_FEED;
  const [raw, sig] = await Promise.all([download(feed + "latest.json", 65536), download(feed + "latest.json.sig", 1024)]);
  if (!verifySignature(raw, sig.toString("utf8"))) throw new Error("업데이트 정보의 서명이 올바르지 않습니다.");
  const m = JSON.parse(raw.toString("utf8"));
  if (m.format !== "shotplan-update-v1" || !VERSION.test(m.version) || m.file !== `shotplan-app-${m.version}.bundle` || !/^[0-9a-f]{64}$/.test(m.sha256) || !Number.isInteger(m.size) || m.size <= 0 || m.size > 5e7) throw new Error("업데이트 정보 형식이 올바르지 않습니다.");
  if (compareVersions(m.version, currentVersion) <= 0) return null;
  // 이 PC에서 실행에 실패했던 버전은 다시 권하지 않는다.
  if (updatesDir && (await readCurrent(updatesDir)).bad.includes(m.version)) return null;
  const shell = parseInt(process.versions.electron, 10) || 0;
  return { version: m.version, notes: String(m.notes || "").slice(0, 2e3), file: m.file, sha256: m.sha256, size: m.size, feed, blocked: Number(m.minElectron || 0) > shell };
}
export async function installUpdate(m, updatesDir) {
  if (m.blocked) throw new Error("이 버전은 전체 설치 파일로 업데이트해야 합니다.");
  const bytes = await download(m.feed + m.file, 5e7);
  if (bytes.length !== m.size || createHash("sha256").update(bytes).digest("hex") !== m.sha256) throw new Error("내려받은 업데이트 파일이 손상되었습니다. 다시 시도해 주세요.");
  const pack = JSON.parse(gunzipSync(bytes, { maxOutputLength: 2e8 }).toString("utf8"));
  if (pack.format !== "shotplan-bundle-v1" || pack.version !== m.version || !pack.files || typeof pack.files !== "object") throw new Error("업데이트 파일 형식이 올바르지 않습니다.");
  const names = Object.keys(pack.files);
  if (!names.includes("dist/main.mjs") || !names.includes("dist/updater.mjs") || !names.includes("package.json")) throw new Error("업데이트 파일에 필요한 내용이 없습니다.");
  await mkdir(updatesDir, { recursive: true });
  const temp = join(updatesDir, `.tmp-${randomUUID()}`), target = join(updatesDir, m.version);
  try {
    for (const name of names) {
      if (!/^[A-Za-z0-9._/-]{1,200}$/.test(name) || name.split("/").includes("..") || isAbsolute(name)) throw new Error("업데이트 파일에 잘못된 경로가 있습니다.");
      const path = normalize(join(temp, name));
      if (!path.startsWith(temp + sep)) throw new Error("업데이트 파일에 잘못된 경로가 있습니다.");
      await mkdir(join(path, ".."), { recursive: true });
      await writeFile(path, Buffer.from(String(pack.files[name]), "base64"));
    }
    await rm(target, { recursive: true, force: true });
    await rename(temp, target);
  } catch (error) {
    await rm(temp, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
  const current = join(updatesDir, "current.json"), tmp = current + "." + randomUUID() + ".tmp";
  await writeFile(tmp, JSON.stringify({ version: m.version, installedAt: new Date().toISOString(), bad: (await readCurrent(updatesDir)).bad }));
  await rename(tmp, current);
  await writeFile(join(updatesDir, "boot.json"), JSON.stringify({ version: m.version, ok: true, fails: 0 })).catch(() => {});
  for (const entry of await readdir(updatesDir).catch(() => [])) if (VERSION.test(entry) && entry !== m.version) await rm(join(updatesDir, entry), { recursive: true, force: true }).catch(() => {});
  return m.version;
}
