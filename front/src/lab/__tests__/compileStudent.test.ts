import { describe, expect, it } from "vitest";
import { compileStudentTsx } from "../runtime/compileStudent";

describe("compileStudentTsx", () => {
  it("blocks forbidden network APIs in code", () => {
    const res = compileStudentTsx("VideoCard.tsx", `export default function A() { fetch("/x"); return <div />; }`);
    expect(res.ok).toBe(false);
  });

  it("allows mentions of fetch inside comments and strings", () => {
    const res = compileStudentTsx(
      "VideoCard.tsx",
      `// fetch("/x") is forbidden\nexport default function A() { return <div>{"fetch(x)"}</div>; }`,
    );
    expect(res.ok).toBe(true);
  });

  it("injects loop guard and aborts infinite loops", () => {
    const res = compileStudentTsx(
      "VideoCard.tsx",
      `export default function A() { while (true) {} return <div />; }`,
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.code).toContain("__labLoopGuard()");

    let count = 0;
    const guard = () => {
      count += 1;
      if (count > 100) throw new Error("loop guard triggered");
    };
    const fn = new Function("require", "module", "exports", "__labLoopGuard", res.code);
    const mod = { exports: {} as { default?: () => unknown } };
    fn(() => ({ jsx: () => null, jsxs: () => null }), mod, mod.exports, guard);
    expect(() => mod.exports.default?.()).toThrow("loop guard triggered");
  });
});
