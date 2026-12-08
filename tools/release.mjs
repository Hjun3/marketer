// 업데이트 배포 도구. 사용법은 tools/README.md 참고.
//   keygen            : 서명용 키를 만든다(개인키는 이 PC에만 저장, 공개키는 화면에 출력).
//   build [--notes "바뀐 점"] [--min-electron 숫자] [--key 경로]
//                     : app 폴더를 묶어 release/<버전>/ 에 업로드할 파일 3개를 만든다.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = join(root, "app");
const args = process.argv.slice(2);
const opt = (name, fallback = "") => {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};
const keyPath = opt("--key", process.env.SHOTPLAN_RELEASE_KEY || join(homedir(), ".shotplan", "release-key.pem"));
const fail = (message) => {
  console.error("\n[실패] " + message + "\n");
  process.exit(1);
};
const publicKeyOf = (key) => createPublicKey(key).export({ type: "spki", format: "der" }).toString("base64");

function keygen() {
  if (existsSync(keyPath)) fail(`이미 키가 있습니다: ${keyPath}\n기존 키를 지우면 이미 배포한 앱이 업데이트를 받지 못합니다. 덮어쓰지 않았습니다.`);
  const { privateKey } = generateKeyPairSync("ed25519");
  mkdirSync(dirname(keyPath), { recursive: true });
  writeFileSync(keyPath, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  console.log(`\n개인키를 저장했습니다: ${keyPath}`);
  console.log("이 파일은 절대 GitHub에 올리거나 남에게 보내지 마세요. 잃어버리면 업데이트를 더 배포할 수 없으니 USB 등에 따로 백업해 두세요.\n");
  console.log("공개키(앱에 넣을 값, 공개해도 안전):");
  console.log(publicKeyOf(privateKey) + "\n");
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

function build() {
  if (!existsSync(keyPath)) fail(`서명 키가 없습니다: ${keyPath}\n먼저 keygen을 실행하거나, 다른 PC에서 만든 키 파일을 이 위치에 복사하세요.`);
  const privateKey = createPrivateKey(readFileSync(keyPath));
  const embedded = /export const UPDATE_PUBLIC_KEY = "([^"]*)"/.exec(readFileSync(join(app, "dist", "updater.mjs"), "utf8"))?.[1] || "";
  if (!embedded) fail("app/dist/updater.mjs 의 UPDATE_PUBLIC_KEY 가 비어 있습니다. 공개키를 먼저 넣어 주세요.");
  if (embedded !== publicKeyOf(privateKey)) fail("이 서명 키가 앱에 들어 있는 공개키와 짝이 맞지 않습니다. 다른 키 파일을 쓰고 있지 않은지 확인하세요.");
  const version = JSON.parse(readFileSync(join(app, "package.json"), "utf8")).version;
  if (!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(version)) fail(`app/package.json 의 version 형식이 올바르지 않습니다: ${version}`);
  const files = {};
  for (const path of [...walk(join(app, "dist")), join(app, "package.json")]) files[relative(app, path).split(sep).join("/")] = readFileSync(path).toString("base64");
  const bundle = gzipSync(JSON.stringify({ format: "shotplan-bundle-v1", version, files }), { level: 9 });
  const file = `shotplan-app-${version}.bundle`;
  const manifest = Buffer.from(JSON.stringify({ format: "shotplan-update-v1", version, file, sha256: createHash("sha256").update(bundle).digest("hex"), size: bundle.length, minElectron: Number(opt("--min-electron", "0")) || 0, notes: opt("--notes", "").replace(/\\n/g, "\n").slice(0, 2e3), date: new Date().toISOString() }, null, 2));
  const out = join(root, "release", version);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, file), bundle);
  writeFileSync(join(out, "latest.json"), manifest);
  writeFileSync(join(out, "latest.json.sig"), sign(null, manifest, privateKey).toString("base64"));
  console.log(`\n버전 ${version} 배포 파일을 만들었습니다 (${(bundle.length / 1024).toFixed(0)} KB):\n  ${out}`);
  console.log(`\nGitHub 릴리스에 이 3개 파일을 올리세요:\n  ${file}\n  latest.json\n  latest.json.sig\n`);
}

const command = args[0];
if (command === "keygen") keygen();
else if (command === "build") build();
else fail("사용법: release keygen  또는  release build --notes \"바뀐 점\"");
