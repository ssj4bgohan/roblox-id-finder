import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const BASE = "http://127.0.0.1:3000";
const out = "shots";
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const errors = [];

const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
const page = await context.newPage();
page.on("pageerror", (error) => errors.push(String(error)));

await page.goto(`${BASE}/?users=builderman,Roblox,fl4ckk0`, { waitUntil: "networkidle" });
await page.waitForSelector(".result-card", { timeout: 30000 });
await page.waitForSelector(".identity-stats", { timeout: 30000 });
await page.screenshot({ path: `${out}/desktop-results.png` });

const body = await page.locator("body").innerText();
if (!/de \w+ de \d{4}/.test(body)) throw new Error("data completa ausente");
if (!/amigos/.test(body) || !/seguidores/.test(body) || !/grupos/.test(body)) throw new Error("stats ausentes");
if (/data desconhecida|data não informada/.test(body)) throw new Error("data ausente");

await page.getByRole("button", { name: "Copiar tudo para o Discord" }).click();
const clipboard = await page.evaluate(() => navigator.clipboard.readText());
if (!clipboard.includes("**Idora — 3 IDs encontrados**")) throw new Error("markdown errado: " + clipboard);
if (!clipboard.includes("via Idora — [")) throw new Error("link ausente: " + clipboard);
await page.waitForSelector("text=3 IDs copiados para o Discord");
await page.screenshot({ path: `${out}/desktop-toast.png` });

await page.locator(".sort-field select").selectOption("name");
const firstUser = await page.locator(".result-card .username").first().innerText();
if (firstUser !== "builderman") throw new Error("ordenação errada: " + firstUser);

await page.getByRole("button", { name: "Copiar todos os IDs" }).click();
if (!(await page.locator("text=3 IDs copiados").count())) throw new Error("toast sem quantidade");

const fiftyOne = Array.from({ length: 51 }, (_, i) => `nome${i}`).join("\n");
await page.locator("#terms").fill(fiftyOne);
await page.getByRole("button", { name: /Buscar IDs/ }).click();
await page.waitForSelector("text=Só os 50 primeiros foram buscados", { timeout: 30000 });
const overflow = await page.locator("text=Só os 50 primeiros foram buscados").innerText();
if (!overflow.includes("nome50")) throw new Error("nome ignorado ausente");
await page.screenshot({ path: `${out}/desktop-overflow.png` });

await page.getByRole("button", { name: "Como funciona" }).click();
await page.waitForSelector("#how-title");
await page.screenshot({ path: `${out}/desktop-modal.png` });
await page.keyboard.press("Escape");

const notFound = await context.newPage();
await notFound.goto(`${BASE}/pagina-que-nao-existe`, { waitUntil: "networkidle" });
if (!(await notFound.locator("body").innerText()).includes("Essa página não existe")) throw new Error("404 perdida");
if ((await notFound.locator('meta[name="robots"]').getAttribute("content")) !== "noindex") throw new Error("404 sem noindex");

const mobile = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
await mobile.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
const mp = await mobile.newPage();
mp.on("pageerror", (error) => errors.push(String(error)));
await mp.goto(`${BASE}/?user=builderman`, { waitUntil: "networkidle" });
await mp.waitForSelector(".result-card", { timeout: 30000 });
await mp.waitForSelector(".identity-stats", { timeout: 30000 });
await mp.screenshot({ path: `${out}/mobile-result.png` });

const overflowX = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
if (overflowX > 1) throw new Error(`overflow horizontal: ${overflowX}px`);

await mp.getByRole("button", { name: "Copiar tudo para o Discord" }).click();
await mp.waitForSelector("text=1 ID copiado para o Discord");
const toast = await mp.locator(".toast").first().boundingBox();
const header = await mp.locator(".site-header").boundingBox();
if (toast && header && toast.y < header.y + header.height) throw new Error("toast cobrindo header");
await mp.screenshot({ path: `${out}/mobile-toast.png` });

await mobile.close();
await context.close();
await browser.close();

if (errors.length) throw new Error("erros de página: " + errors.join(" | "));
console.log("visual-check OK");
