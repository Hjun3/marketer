// 시작점: 앱 데이터 폴더에 설치된 업데이트가 함께 들어 있는 버전보다 새것이면 그것을, 아니면 함께 들어 있는 코드를 실행한다.
// 업데이트 버전이 두 번 연속 화면을 띄우지 못하면 그 버전을 제외하고 함께 들어 있는 코드로 돌아간다.
import { app } from "electron";
import { readFileSync, writeFileSync, mkdirSync, rmSync, appendFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// 메모장 등이 앞에 붙이는 BOM 문자가 있어도 읽을 수 있게 한다.
const bundled = (() => {
  try {
    return JSON.parse(readFileSync(join(here, "package.json"), "utf8").replace(/^\uFEFF/, "")).version || app.getVersion();
  } catch {
    return app.getVersion();
  }
})();
const dataDir = process.env.SHOTPLAN_DATA_DIR || join(app.getPath("appData"), "Shotplan Personal");
const updates = join(dataDir, "updates");
const cmp = (a, b) => {
  const pa = String(a).split(".").map((n) => parseInt(n, 10) || 0), pb = String(b).split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
  return 0;
};
const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};
const writeJson = (p, v) => {
  try {
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, JSON.stringify(v));
  } catch {
  }
};
const log = (line) => {
  try {
    mkdirSync(join(dataDir, "logs"), { recursive: true });
    appendFileSync(join(dataDir, "logs", "update.log"), `${new Date().toISOString()} ${line}\n`);
  } catch {
  }
};
const markBad = (current, version) => writeJson(join(updates, "current.json"), { ...current, bad: [...new Set([...(current.bad || []), version])] });

let version = bundled, target = "", current = null;
// 이 단계에서 무엇이 실패하든(파일 잠김 등) 앱은 함께 들어 있는 버전으로 반드시 켜져야 한다.
try {
  current = process.env.SHOTPLAN_NO_UPDATE ? null : readJson(join(updates, "current.json"));
  if (current && /^\d+\.\d+\.\d+$/.test(current.version) && cmp(current.version, bundled) > 0 && !(current.bad || []).includes(current.version)) {
    const boot = readJson(join(updates, "boot.json")) || {}, fails = boot.version === current.version && boot.ok === false ? (boot.fails || 0) + 1 : 0;
    // 함께 들어 있는 코드(바꿀 수 없는 쪽)의 공개키로, 설치된 업데이트가 서명된 원본 그대로인지 매번 확인한다.
    const { verifyInstalled } = await import(pathToFileURL(join(here, "dist", "updater.mjs")).href);
    const intact = await verifyInstalled(join(updates, current.version), current.version);
    if (!intact) {
      log(`${current.version} 업데이트 파일 검사 실패 - 함께 들어 있는 버전으로 실행`);
      // 먼저 "설치됨" 표시부터 지워 다음 실행에도 쓰이지 않게 하고, 폴더는 지울 수 있으면 지운다(다음 설치 때 다시 정리됨).
      try {
        rmSync(join(updates, "current.json"), { force: true });
      } catch {
      }
      try {
        rmSync(join(updates, current.version), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch (error) {
        log(`${current.version} 폴더를 지우지 못함: ${error?.code || error}`);
      }
    } else if (fails >= 2) markBad(current, current.version);
    else {
      version = current.version;
      target = join(updates, current.version, "dist", "main.mjs");
      writeJson(join(updates, "boot.json"), { version, ok: false, fails });
    }
  }
} catch (error) {
  log(`업데이트 확인 중 오류 - 함께 들어 있는 버전으로 실행: ${error?.message || error}`);
  version = bundled;
  target = "";
}
globalThis.__shotplanBoot = { version, bundled, updated: !!target, markOk: () => target && writeJson(join(updates, "boot.json"), { version, ok: true, fails: 0 }) };
try {
  await import(pathToFileURL(target || join(here, "dist", "main.mjs")).href);
} catch (error) {
  if (!target) throw error;
  markBad(current, version);
  app.relaunch();
  app.exit(0);
}
