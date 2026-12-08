// 업데이트 배포 도구. 사용법은 tools/README.md 참고.
//   keygen            : 서명용 키를 비밀번호로 잠가서 만든다(개인키는 이 PC에만 저장, 공개키는 화면에 출력).
//   check             : 비밀번호가 맞는지, 앱에 들어 있는 공개키와 짝이 맞는지만 확인한다(파일은 만들지 않음).
//   protect           : 비밀번호 없이 저장된 기존 키에 비밀번호를 건다(키 자체는 그대로).
//   build [--notes "바뀐 점"] [--min-electron 숫자] [--key 경로]
//                     : app 폴더를 묶어 release/<버전>/ 에 업로드할 파일 3개를 만든다.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { createInterface } from "node:readline";
import { ReadStream } from "node:tty";
import { openSync } from "node:fs";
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
// 비밀번호 입력: 터미널이면 입력한 글자를 화면에 표시하지 않는다.
// Shotplan.exe(Electron)로 실행하면 윈도우에서 표준 입력이 연결되지 않으므로, 콘솔을 직접 열어 키보드 입력을 받는다.
let lineReader = null, consoleInput;
function keyboard() {
  if (consoleInput !== undefined) return consoleInput;
  consoleInput = process.stdin.isTTY ? process.stdin : null;
  if (!consoleInput) {
    try {
      const stream = new ReadStream(openSync(process.platform === "win32" ? "\\\\.\\CONIN$" : "/dev/tty", "r+"));
      if (stream.isTTY) consoleInput = stream;
    } catch {
    }
  }
  return consoleInput;
}
async function ask(question) {
  process.stdout.write(question);
  const stdin = keyboard() || process.stdin;
  if (!stdin.isTTY) {
    lineReader ||= createInterface({ input: stdin })[Symbol.asyncIterator]();
    const { value, done } = await lineReader.next();
    process.stdout.write("\n");
    if (done) fail("비밀번호를 입력받지 못했습니다.");
    return value;
  }
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");
  return new Promise((done) => {
    let text = "";
    const onData = (chunk) => {
      for (const c of chunk) {
        if (c === "\r" || c === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          return done(text);
        }
        if (c === "\u0003") {
          process.stdout.write("\n");
          process.exit(130);
        }
        if (c === "\u007f" || c === "\b") text = text.slice(0, -1);
        else if (c >= " ") text += c;
      }
    };
    stdin.on("data", onData);
  });
}
async function newPassword() {
  const first = await ask("새 비밀번호(8자 이상, 입력해도 화면에 보이지 않습니다): ");
  if (first.length < 8) fail("비밀번호는 8자 이상이어야 합니다.");
  if (await ask("한 번 더 입력: ") !== first) fail("두 비밀번호가 다릅니다.");
  return first;
}
const isEncrypted = (pem) => pem.includes("ENCRYPTED PRIVATE KEY");
const savePrivate = (key, passphrase) => {
  mkdirSync(dirname(keyPath), { recursive: true });
  writeFileSync(keyPath, key.export({ type: "pkcs8", format: "pem", cipher: "aes-256-cbc", passphrase }), { mode: 0o600 });
};
async function loadPrivate() {
  if (!existsSync(keyPath)) fail(`서명 키가 없습니다: ${keyPath}\n먼저 keygen을 실행하거나, 다른 PC에서 만든 키 파일을 이 위치에 복사하세요.`);
  const pem = readFileSync(keyPath, "utf8");
  if (!isEncrypted(pem)) fail("서명 키에 비밀번호가 걸려 있지 않습니다. 먼저 protect를 실행해 비밀번호를 걸어 주세요.");
  const passphrase = await ask("서명 키 비밀번호: ");
  try {
    return createPrivateKey({ key: pem, passphrase });
  } catch {
    fail("비밀번호가 맞지 않습니다.");
  }
}
const publicKeyOf = (key) => createPublicKey(key).export({ type: "spki", format: "der" }).toString("base64");

async function keygen() {
  if (existsSync(keyPath)) fail(`이미 키가 있습니다: ${keyPath}\n기존 키를 지우면 이미 배포한 앱이 업데이트를 받지 못합니다. 덮어쓰지 않았습니다.`);
  const passphrase = await newPassword();
  const { privateKey } = generateKeyPairSync("ed25519");
  savePrivate(privateKey, passphrase);
  console.log(`\n비밀번호로 잠근 개인키를 저장했습니다: ${keyPath}`);
  console.log("이 파일과 비밀번호는 절대 GitHub에 올리거나 남에게 보내지 마세요. 둘 중 하나라도 잃어버리면 업데이트를 더 배포할 수 없으니 따로 백업해 두세요.\n");
  console.log("공개키(앱에 넣을 값, 공개해도 안전):");
  console.log(publicKeyOf(privateKey) + "\n");
}

async function protect() {
  if (!existsSync(keyPath)) fail(`서명 키가 없습니다: ${keyPath}`);
  const pem = readFileSync(keyPath, "utf8");
  if (isEncrypted(pem)) fail("이미 비밀번호가 걸려 있습니다.");
  const key = createPrivateKey(pem), passphrase = await newPassword();
  savePrivate(key, passphrase);
  if (publicKeyOf(createPrivateKey({ key: readFileSync(keyPath, "utf8"), passphrase })) !== publicKeyOf(key)) fail("저장한 키를 다시 확인하지 못했습니다.");
  console.log(`\n비밀번호를 걸었습니다: ${keyPath}\n키 자체는 그대로라 이미 배포한 앱도 계속 업데이트를 받습니다.\n`);
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

async function build() {
  const embedded = /export const UPDATE_PUBLIC_KEY = "([^"]*)"/.exec(readFileSync(join(app, "dist", "updater.mjs"), "utf8"))?.[1] || "";
  if (!embedded) fail("app/dist/updater.mjs 의 UPDATE_PUBLIC_KEY 가 비어 있습니다. 공개키를 먼저 넣어 주세요.");
  const privateKey = await loadPrivate();
  if (embedded !== publicKeyOf(privateKey)) fail("이 서명 키가 앱에 들어 있는 공개키와 짝이 맞지 않습니다. 다른 키 파일을 쓰고 있지 않은지 확인하세요.");
  const version = JSON.parse(readFileSync(join(app, "package.json"), "utf8").replace(/^\uFEFF/, "")).version;
  if (!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(version)) fail(`app/package.json 의 version 형식이 올바르지 않습니다: ${version}`);
  // 앱 안 "업데이트 내역"에 보일 내용이 없으면 배포하지 않는다.
  let entry = null;
  try {
    entry = JSON.parse(readFileSync(join(app, "dist", "changelog.json"), "utf8").replace(/^\uFEFF/, "")).find((e) => e.version === version);
  } catch {
    fail("app/dist/changelog.json 을 읽지 못했습니다. JSON 형식을 확인해 주세요.");
  }
  if (!entry || !entry.items?.length) fail(`app/dist/changelog.json 에 버전 ${version} 내역을 먼저 적어 주세요.`);
  const files = {};
  for (const path of [...walk(join(app, "dist")), join(app, "package.json")]) files[relative(app, path).split(sep).join("/")] = readFileSync(path).toString("base64");
  const bundle = gzipSync(JSON.stringify({ format: "shotplan-bundle-v1", version, files }), { level: 9 });
  const file = `shotplan-app-${version}.bundle`;
  const manifest = Buffer.from(JSON.stringify({ format: "shotplan-update-v1", version, file, sha256: createHash("sha256").update(bundle).digest("hex"), size: bundle.length, minElectron: Number(opt("--min-electron", "0")) || 0, notes: (opt("--notes", "") || entry.items.map((i) => "• " + i).join("\\n")).replace(/\\n/g, "\n").slice(0, 2e3), date: new Date().toISOString() }, null, 2));
  const out = join(root, "release", version);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, file), bundle);
  writeFileSync(join(out, "latest.json"), manifest);
  writeFileSync(join(out, "latest.json.sig"), sign(null, manifest, privateKey).toString("base64"));
  console.log(`\n버전 ${version} 배포 파일을 만들었습니다 (${(bundle.length / 1024).toFixed(0)} KB):\n  ${out}`);
  console.log(`\nGitHub 릴리스에 이 3개 파일을 올리세요:\n  ${file}\n  latest.json\n  latest.json.sig\n`);
}

const command = args[0];
if (command === "keygen") await keygen();
else if (command === "protect") await protect();
else if (command === "check") {
  const key = await loadPrivate();
  const embedded = /export const UPDATE_PUBLIC_KEY = "([^"]*)"/.exec(readFileSync(join(app, "dist", "updater.mjs"), "utf8"))?.[1] || "";
  console.log(embedded === publicKeyOf(key) ? "\n비밀번호가 맞고, 앱에 들어 있는 공개키와도 짝이 맞습니다.\n" : "\n비밀번호는 맞지만 앱에 들어 있는 공개키와 짝이 맞지 않습니다.\n");
}
else if (command === "build") await build();
else fail("사용법: release keygen | release protect | release check | release build --notes \"바뀐 점\"");
process.exit(0);
