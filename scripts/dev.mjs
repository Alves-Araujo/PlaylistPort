// Runs the Next.js dev server and the background worker side by side.
import { spawn } from "node:child_process";

const processes = [
  { name: "web", color: "\x1b[36m", args: ["run", "dev:web"] },
  { name: "worker", color: "\x1b[35m", args: ["run", "dev:worker"] },
];

const children = processes.map(({ name, color, args }) => {
  const child = spawn("npm", args, { stdio: ["inherit", "pipe", "pipe"], env: process.env });
  const prefix = `${color}[${name}]\x1b[0m `;
  const pipe = (stream, target) =>
    stream.on("data", (chunk) => {
      for (const line of chunk.toString().split("\n")) if (line.trim()) target.write(prefix + line + "\n");
    });
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on("exit", (code) => {
    console.log(`${prefix}exited with code ${code}`);
    shutdown(code ?? 0);
  });
  return child;
});

let shuttingDown = false;
function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) if (!child.killed) child.kill("SIGTERM");
  setTimeout(() => process.exit(code), 500);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
