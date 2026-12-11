import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const BASE = "http://127.0.0.1:3000";
const out = "shots";
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const importErrors = [];

const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  deviceScaleFactor: 1,
});
await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
const page = await context.newPage();
page.on("pageerror", (error) => importErrors.push(String(error)));

await page.goto(`${BASE}/?users=builderman,Roblox,fl4ckk0`, { waitUntil: "networkidle" });
await page.waitForSelector(".result-card", { timeout: 30000 });
await page.waitForFunction(() => document.querySelectorAll(".result-card").length >= 3);
await page.screenshot({ path: `${out}/desktop-results.png`, fullPage: false });

const body = await page.locator("body").innerText();
if (!/de \w+ de \d{4}/.test(body)) throw new Error("data completa ausente");
if (!/amigos|seguidores|seguindo|grupos/.test(body)) throw new Error("estatísticas ausentes");
if (/data desconhecida|data não informada/.test(body)) throw new Error("data ausente no lote");

await page.getByRole("button", { name: "Copiar tudo para o Discord" }).click();
const clipboard = await page.evaluate(() => navigator.clipboard.readText());
if (!clipboard.includes("**Idora — 3 IDs encontrados**")) throw new Error("markdown errado: " + clipboard);
if (!clipboard.includes("via Idora — [")) throw new Error("link ausente: " + clipboard);
await page.waitForSelector("text=3 IDs copiados para o Discord");
await page.screenshot({ path: `${out}/desktop-toast.png`, fullPage: false });

await page.locator(".sort-field select").selectOption("name");
const firstUser = await page.locator(".result-card .username").first().innerText();
if (firstUser !== "builderman") throw new Error("ordenação por nome errada: " + firstUser);

const select = page.locator(".sort-field select");
if (!(await select.isVisible())) throw new Error("seletor de ordenação invisível");

await page.getByRole("button", { name: "Copiar todos os IDs" }).click();
if (!(await page.locator("text=3 IDs copiados").count())) throw new Error("toast de IDs sem quantidade");

// 51 nomes: o excedente precisa ser anunciado.
const fiftyOne = Array.from({ length: 51 }, (_, i) => `nome${i}`).join("\n");
await page.locator("#terms").fill(fiftyOne);
await page.getByRole("button", { name: /Buscar IDs/ }).click();
await page.waitForSelector("text=Só os 50 primeiros foram buscados", { timeout: 30000 });
const overflowToast = await page.locator("text=Só os 50 primeiros foram buscados").innerText();
if (!overflowToast.includes("nome50")) throw new Error("nome ignorado não listado: " + overflowToast);
await page.screenshot({ path: `${out}/desktop-overflow.png`, fullPage: false });

// Modal continua funcionando.
await page.getByRole("button", { name: "Como funciona" }).click();
await page.waitForSelector("#how-title");
await page.screenshot({ path: `${out}/desktop-modal.png`, fullPage: false });
await page.keyboard.press("Escape");

// 404 própria.
const notFound = await context.newPage();
await notFound.goto(`${BASE}/pagina-que-nao-existe`, { waitUntil: "networkidle" });
const nfText = await notFound.locator("body").innerText();
if (!nfText.includes("Essa página não existe")) throw new Error("404 perdida");
const robots = await notFound.locator('meta[name="robots"]').getAttribute("content");
if (robots !== "noindex") throw new Error("404 sem noindex");
await notFound.screenshot({ path: `${out}/desktop-404.png`, fullPage: false });

// Mobile.
const mobile = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
await mobile.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
const mp = await mobile.newPage();
mp.on("pageerror", (error) => importErrors.push(String(error)));
await mp.goto(`${BASE}/?user=builderman`, { waitUntil: "networkidle" });
await mp.waitForSelector(".result-card", { timeout: 30000 });
await mp.screenshot({ path: `${out}/mobile-result.png`, fullPage: false });

const overflowX = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
if (overflowX > 1) throw new Error(`mobile com overflow horizontal: ${overflowX}px`);

await mp.getByRole("button", { name: "Copiar tudo para o Discord" }).click();
await mp.waitForSelector("text=1 ID copiado para o Discord");
const toastBox = await mp.locator(".toast").first().boundingBox();
const headerBox = await mp.locator(".site-header").boundingBox();
if (toastBox && headerBox && toastBox.y < headerBox.y + headerBox.height) {
  throw new Error("toast cobrindo o header");
}
await mp.screenshot({ path: `${out}/mobile-toast.png`, fullPage: false });

await mobile.close();
await context.close();
await browser.close();

if (importErrors.length) throw new Error("erros de página: " + importErrors.join(" | "));
console.log("visual-check OK");
