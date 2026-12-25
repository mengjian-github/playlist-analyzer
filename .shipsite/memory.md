# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
- 2026-12-25 · Playlist Analyzer mounts the platform's unified Google sign-in bridge and verified Stripe relay modules in worker.mjs on the current code, sharing the site fulfillment logic, without creating new pages or changing pricin — owner's words: "Mount the platform unified Google sign-in bridge and verified Stripe relay modules in worker.mjs on the current code (exact provided files), sharing the site fulfillment logic; never create pages or change pricing, and set the verified isolated preview and production D1 bindings and worker-first API handling in wrangler.toml." — why: The operator wants the platform's existing auth and payment infrastructure wired into the site's existing code rather than new surface area built. (from owner)

## Never do
- 2026-12-21 · 免费优先阶段：任何页面不加登录或结账入口（按钮、链接、/sign-in/ 路由都不行），后端路由照常存在并应答。 — why: 业主的 Google/Stripe 密钥尚未接入；检查会拒绝任何登录或结账控件，免费层不因此受影响。 (from run_770c1e9c-06f)

## Product decisions
- 2026-12-21 · Maker chose build_backend: Make the backend floor pass so this tree publishes. Everything else (pages, copy, design) is built and was not named by any finding; do not touch it, and keep t — why: The failed build check names only the backend floor: the previous engineer's session ended mid-build (session_ended_on_runner after command 347) with worker.mjs still the starter Worker serving pages only and backend-manifest.json missing, (from run_770c1e9c-06f)

## Open issues
- 2026-12-24 · QA keeps finding: build-gate:/:tool-sample-failing:playlist-audit/audio-bpm-and-key: the built tool does not give what this acceptance sample expects (contains: expected output to include 8B; saw: Audit reportPlaylists0  — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_da78a00c-676-infra-qa)

## Lessons
- 2026-12-21 · 首轮构建唯一失败项是后端地板：worker.mjs 停在起始模板（无任何 /api 路由）且缺 backend-manifest.json，发布被拒。Worker 必须按 backend-contract.md 实现 auth/config、auth/me、pay/plan、pay/checkout、pay/webhook、_site/contact、_site/events，清单为 shipsite.backend-manifest. — why: 上一轮工程师会话在命令 347 处中断，后端工作未开始；契约缺失密钥行为（sign_in_ready=false、stripe_not_connected、验签 400）不阻塞构建。 (from run_770c1e9c-06f)
