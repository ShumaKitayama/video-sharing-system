/* ===================================================
 * lab/runtime/previewBridge.ts
 * [保護] プレビュー（iframe の中）で、親から届いたコードを動かす
 * =================================================== */

import { compileStudentTsx, type LabError } from "./compileStudent";
import { loadStudentModules } from "./moduleLoader";
import { getStudentModule, setStudentModules, type StudentModules } from "./studentRegistry";
import { setStudentCss } from "./studentCss";
import { STUDENT_MODULE_NAMES, type StudentModuleName } from "./studentFiles";
import {
  postToParent,
  setApplyingFlag,
  type ToPreviewMessage,
} from "./labMessages";

let lastCompiledSources: Partial<Record<StudentModuleName, string>> = {};

function applySources(sources: Record<string, string> | null): void {
  if (sources === null) {
    lastCompiledSources = {};
    setStudentModules(null);
    setStudentCss(null);
    postToParent({ type: "lab:applied", errors: [] });
    return;
  }

  // 無限ループで止まったら、この目印が消えずに残る
  setApplyingFlag(true);

  const errors: LabError[] = [];
  const compiledCode: Partial<Record<StudentModuleName, string>> = {};
  const preserved: Partial<StudentModules> = {};

  for (const name of STUDENT_MODULE_NAMES) {
    const file = `${name}.tsx`;
    const source = sources[file];
    if (source === undefined) continue; // 本物を使う

    if (lastCompiledSources[name] === source) {
      preserved[name] = getStudentModule(name);
      continue;
    }

    const result = compileStudentTsx(file, source);
    if (result.ok) {
      compiledCode[name] = result.code;
      lastCompiledSources[name] = source;
    } else {
      errors.push(result.error);
    }
  }

  const loaded = loadStudentModules(compiledCode);
  errors.push(...loaded.errors);

  const merged = { ...loaded.modules, ...preserved } as StudentModules;
  setStudentModules(merged);
  setStudentCss(sources["index.css"] ?? null);

  // 描き直しが終わってから目印を消して、親に返事をする
  setTimeout(() => {
    setApplyingFlag(false);
    postToParent({ type: "lab:applied", errors });
  }, 0);
}

export function startPreviewBridge(): void {
  window.addEventListener("message", (event: MessageEvent<ToPreviewMessage>) => {
    if (event.origin !== window.location.origin) return;
    if (event.source !== window.parent) return;
    if (event.data?.type !== "lab:apply") return;
    applySources(event.data.sources);
  });

  postToParent({ type: "lab:ready" });
}
