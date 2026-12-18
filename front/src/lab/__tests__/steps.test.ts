import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { lessonSteps } from "../lessons/steps";
import { applyStepEdits, defaultBlankValue } from "../labState";
import { compileStudentTsx } from "../runtime/compileStudent";

function loadRealStudentSources(): Record<string, string> {
  const srcRoot = path.resolve(__dirname, "../..");
  return {
    "index.css": fs.readFileSync(path.join(srcRoot, "styles/index.css"), "utf-8"),
    "VideoCard.tsx": fs.readFileSync(path.join(srcRoot, "components/student/VideoCard.tsx"), "utf-8"),
    "VideoGrid.tsx": fs.readFileSync(path.join(srcRoot, "components/student/VideoGrid.tsx"), "utf-8"),
    "CommentItem.tsx": fs.readFileSync(path.join(srcRoot, "components/student/CommentItem.tsx"), "utf-8"),
    "CommentList.tsx": fs.readFileSync(path.join(srcRoot, "components/student/CommentList.tsx"), "utf-8"),
    "ChannelAvatar.tsx": fs.readFileSync(path.join(srcRoot, "components/student/ChannelAvatar.tsx"), "utf-8"),
  };
}

describe("lessonSteps integrity", () => {
  it("matches every find string in student files and compiles cleanly", () => {
    const working = loadRealStudentSources();

    for (const step of lessonSteps) {
      if (!step.file) continue;
      const values: Record<string, string> = {};
      for (const blank of step.blanks) {
        if (blank.answer !== undefined) {
          values[blank.id] = blank.answer;
        } else if (blank.kind === "choice" && blank.options?.length) {
          values[blank.id] = blank.options[0];
        } else {
          values[blank.id] = defaultBlankValue(blank);
        }
      }

      const next = applyStepEdits(working[step.file], step, values);
      expect(next, `step "${step.id}" find string did not match ${step.file}`).not.toBeNull();
      working[step.file] = next!;

      if (step.file.endsWith(".tsx")) {
        const compiled = compileStudentTsx(step.file, working[step.file]);
        expect(compiled.ok, `step "${step.id}" failed to compile`).toBe(true);
      }
    }
  });
});
