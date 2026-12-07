// Renders public/icon.svg into the PNGs that @capacitor/assets expects.
import sharp from "sharp";
import fs from "node:fs";

const svg = fs.readFileSync("public/icon.svg");
fs.mkdirSync("assets", { recursive: true });

const icon = (size) => sharp(svg, { density: 384 }).resize(size, size);

await icon(1024).png().toFile("assets/icon-only.png");
await sharp({ create: { width: 1024, height: 1024, channels: 4, background: "#4f46e5" } })
  .png().toFile("assets/icon-background.png");
await sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite([{ input: await icon(640).png().toBuffer(), gravity: "center" }])
  .png().toFile("assets/icon-foreground.png");

const logo = await icon(640).png().toBuffer();
const splash = (bg) =>
  sharp({ create: { width: 2732, height: 2732, channels: 4, background: bg } })
    .composite([{ input: logo, gravity: "center" }]);
await splash("#0f172a").png().toFile("assets/splash.png");
await splash("#0f172a").png().toFile("assets/splash-dark.png");
console.log("assets generated");
