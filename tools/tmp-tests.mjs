// Temporary (deleted at the end of this turn): runs test groups side by side and prints each group's totals
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
const groups = { combat: ["combat"], "characters+items+dice": ["characters", "items", "dice"], "server+games+ships": ["server", "games", "ships"], interiors: ["interiors"], world: ["world"] };
const want = process.argv.slice(2);
const runs = Object.entries(groups).filter(([name]) => !want.length || want.includes(name)).map(([name, dirs]) => new Promise((resolve) => {
  const files = dirs.flatMap((d) => readdirSync(`tests/${d}`).filter((f) => f.endsWith(".test.ts")).map((f) => `tests/${d}/${f}`));
  const p = spawn(process.execPath, ["--import", "tsx", "--test", "--test-force-exit", ...files], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  p.stdout.on("data", (b) => (out += b));
  p.stderr.on("data", (b) => (out += b));
  p.on("close", () => {
    const pick = (k) => out.match(new RegExp(`ℹ ${k} (\\d+)`))?.[1] ?? "?";
    const failed = out.split("\n").filter((l) => /^not ok|^# Subtest|✖/.test(l) && !/^✖ failing tests/.test(l)).slice(0, 8);
    resolve(`${name}: ${pick("tests")} tests, ${pick("pass")} pass, ${pick("fail")} fail, ${pick("skipped")} skipped${failed.length ? "\n  " + failed.join("\n  ") : ""}`);
  });
}));
for (const line of await Promise.all(runs)) console.log(line);
