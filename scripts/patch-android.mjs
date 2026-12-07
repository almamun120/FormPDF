// Run after `npx cap add android`. Idempotent: injects version + release signing into android/app/build.gradle
import fs from "node:fs";

const file = "android/app/build.gradle";
let g = fs.readFileSync(file, "utf8");
if (g.includes("// PFS-PATCHED")) {
  console.log("already patched");
  process.exit(0);
}

const versionCode = process.env.VERSION_CODE || "1";
const versionName = process.env.VERSION_NAME || "1.0.0";

g = g.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
g = g.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

// signing config reads env vars (set in CI); falls back to debug signing when absent
const signing = `
    signingConfigs {
        release {
            def ksPath = System.getenv("KEYSTORE_PATH")
            if (ksPath) {
                storeFile file(ksPath)
                storePassword System.getenv("KEYSTORE_PASSWORD")
                keyAlias System.getenv("KEY_ALIAS")
                keyPassword System.getenv("KEY_PASSWORD")
            }
        }
    }
`;
g = g.replace(/android\s*\{/, (m) => m + signing);
g = g.replace(/buildTypes\s*\{\s*release\s*\{/, (m) =>
  m + `\n            if (System.getenv("KEYSTORE_PATH")) { signingConfig signingConfigs.release }`);
g += "\n// PFS-PATCHED\n";
fs.writeFileSync(file, g);
console.log("patched build.gradle");
