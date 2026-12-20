import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
let stopping = false;

const children: ChildProcess[] = [
  spawn("bun", ["--watch", "apps/server/src/index.ts"], { cwd: root, stdio: "inherit", env: process.env }),
  spawn("bun", ["run", "--cwd", "apps/web", "dev"], { cwd: root, stdio: "inherit", env: process.env }),
];

function stop(code: number) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.killed) child.kill();
  }
  setTimeout(() => process.exit(code), 500).unref();
}

for (const child of children) {
  child.on("exit", (code) => {
    if (!stopping) stop(code ?? 1);
  });
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
