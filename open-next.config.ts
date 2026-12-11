import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Configuração mínima do OpenNext para Cloudflare Workers.
// Cache incremental (R2/KV) é opcional; veja
// https://opennext.js.org/cloudflare/caching se quiser habilitar.
export default defineCloudflareConfig();
