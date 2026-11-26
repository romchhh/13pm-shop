#!/usr/bin/env node
/**
 * Швидка перевірка після npm install (не чіпати major без оновлення package.json).
 */
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

const want = {
  next: pkg.dependencies.next,
  prisma: pkg.devDependencies.prisma,
  zod: pkg.dependencies.zod,
  "next-auth": pkg.dependencies["next-auth"],
};

const errors = [];

function readInstalled(name) {
  try {
    const p = JSON.parse(
      readFileSync(join(root, "node_modules", name, "package.json"), "utf8")
    );
    return p.version;
  } catch {
    return null;
  }
}

for (const [name, expected] of Object.entries(want)) {
  const mod = name === "prisma" ? "prisma" : name;
  const got = readInstalled(mod);
  if (!got) {
    errors.push(`${name}: не встановлено`);
    continue;
  }
  if (got !== expected) {
    errors.push(`${name}: очікується ${expected}, зараз ${got}`);
  }
}

if (gotPrismaMajor(readInstalled("prisma")) >= 7) {
  errors.push("prisma 7.x заборонено — виконайте git pull && rm -rf node_modules && npm ci");
}

function gotPrismaMajor(v) {
  if (!v) return 0;
  return Number(String(v).split(".")[0]) || 0;
}

if (errors.length) {
  console.error("✗ Перевірка залежностей:\n", errors.map((e) => `  - ${e}`).join("\n"));
  console.error("\nНе використовуйте npm audit fix --force. Лише: npm ci");
  process.exit(1);
}

console.log("✓ Залежності відповідають package.json");