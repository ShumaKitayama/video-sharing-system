/* ===================================================
 * lab/runtime/studentRegistry.ts
 * [保護] 生徒の部品の「差し替え表」
 *
 * ページは生徒の部品を直接 import せず、この表から取り出す。
 * - ふだん     : 表には本物（リポジトリのファイル）が入っている
 * - Lab の中   : ブラウザで変換した「生徒が書いた版」に入れ替わる
 * =================================================== */

import { useSyncExternalStore } from "react";
import * as VideoCardModule from "../../components/student/VideoCard";
import * as VideoGridModule from "../../components/student/VideoGrid";
import * as CommentItemModule from "../../components/student/CommentItem";
import * as CommentListModule from "../../components/student/CommentList";
import * as ChannelAvatarModule from "../../components/student/ChannelAvatar";
import { STUDENT_MODULE_NAMES, type StudentModuleName } from "./studentFiles";

/** 1ファイル分の export（default や formatViewCount など） */
export type ModuleExports = Record<string, unknown>;

export type StudentModules = Record<StudentModuleName, ModuleExports>;

/** 本物の部品（壊れたときの避難先にもなる） */
export const builtinModules: StudentModules = {
  VideoCard: VideoCardModule,
  VideoGrid: VideoGridModule,
  CommentItem: CommentItemModule,
  CommentList: CommentListModule,
  ChannelAvatar: ChannelAvatarModule,
};

let currentModules: StudentModules = builtinModules;
let globalVersion = 0;
const moduleVersions: Record<StudentModuleName, number> = {
  VideoCard: 0,
  VideoGrid: 0,
  CommentItem: 0,
  CommentList: 0,
  ChannelAvatar: 0,
};
const listeners = new Set<() => void>();

export function getStudentModule(name: StudentModuleName): ModuleExports {
  return currentModules[name];
}

export function getBuiltinModule(name: StudentModuleName): ModuleExports {
  return builtinModules[name];
}

/** 部品を入れ替える。実際に参照が変わったモジュールだけバージョンを上げる */
export function setStudentModules(modules: StudentModules | null): void {
  const next = modules ?? builtinModules;
  let changed = false;
  for (const name of STUDENT_MODULE_NAMES) {
    if (next[name] !== currentModules[name]) {
      moduleVersions[name] += 1;
      changed = true;
    }
  }
  currentModules = next;
  if (changed) {
    globalVersion += 1;
    listeners.forEach((listener) => listener());
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 部品のいずれかが入れ替わるたびに数字が増える */
export function useStudentRegistryVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => globalVersion,
    () => globalVersion,
  );
}

/** 指定したモジュールが入れ替わるたびに数字が増える */
export function useStudentModuleVersion(name: StudentModuleName): number {
  return useSyncExternalStore(
    subscribe,
    () => moduleVersions[name],
    () => moduleVersions[name],
  );
}
