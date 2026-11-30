# Phase 3 — Voice interface: review record

Backend, DB schema, Dockerfile and docker-compose.yml are **byte-identical to Phase 2** (verified with `diff -rq`).
`/api/interpret` was NOT added: parsing lives in the frontend (`frontend/src/logic/`), as requested.

## Voice workflow demo (Chrome/Edge, `http://localhost:8080`, or the text box on any browser)
1. Open the app. Pick **Hinglish** or **हिन्दी**. Tap the big mic (allow the microphone).
2. Say: *"Aaj 8 ghante kaam kiya, 700 rupaye mazdoori tay hui."* The transcript appears; a card shows date (today), 8 hours, ₹700 and the label "Abhi save nahi hua". The app speaks: *"Aaj 8 ghante kaam aur 700 rupaye mazdoori record karun?"* and listens.
3. Say **"haan"** → saved (one record). Dashboard and history update from the API. (Say **"nahi"/"cancel"** → nothing saved. Say **"badlo"** or **"nahi 800 rupaye"** → correct the amount; a new read-back + a new "haan" is required.)
4. Tap mic: *"Thekedar ne 500 rupaye diye."* → read-back → **"haan"**.
5. Tap mic: *"Mere kitne paise baaki hain?"* → spoken + shown: *"Aapki recorded mazdoori ₹700 hai. ₹500 mile hain. ₹200 baaki hain."*
6. No mic / unsupported browser: type the same sentences in the text box (example chips fill it). Typing "haan" confirms. The Confirm / Badlo / Cancel buttons do the same as the voice commands.
Other things to try: *"aaj 8 ghante kaam kiya"* (asks the wage; "pata nahi" saves it as unknown/null), *"kitne din kaam kiya"*, *"mera hisaab dikhao"*, Devanagari phrases, *"saat sau rupaye"*, *"dedh sau"*.

## Safety behaviour (all covered by tests)
- Save APIs are called from one method, `FlowController.confirm()`; it runs only after "haan"/typed yes or the Confirm button. Double "haan"/double-tap is ignored while saving.
- `confirmed: true` is set only in the payload builders, used only by `confirm()`.
- Amounts: parsed to integer **hundredths = paise** from digits or Hindi/English number words; sent as `*_paise` integers. Text boxes convert by string split (max 2 decimals). No `parseFloat`/`toFixed`.
- `client_request_id`: new UUID per pending entry, regenerated when its content changes, **kept on retry** after a network failure (backend dedupes).
- `agreed_wage_paise: null` only when the worker says the wage is unknown ("pata nahi"), or ticks "Mazdoori pata nahi". Otherwise the app asks.
- No balance arithmetic in the UI: dashboard/answers use `GET /api/summary`. Hinglish speaks the API's `spoken_hi` verbatim; Hindi composes a Devanagari sentence from the API's display strings.
- Never guesses: low confidence (<0.5) → "dobara bolein"; recognition alternatives that disagree on amount/hours or on yes/no → ask again; unsupported number words (sava/paune), "500 paise", two conflicting amounts, month-name dates, multi-day phrases, and "8 ghante kaam kiya 700 mile" (work vs payment) all fall back to a question or the manual fields.
- Dates: omitted → today in Asia/Kolkata and shown on the card; "kal/parso" → past dates (unless a future word like "milenge" is present → date must be confirmed by the user).

## Files
New: `frontend/src/{types,api}.ts`, `logic/{lexicon,numbers,parser,commands,pending,i18n,flow,ports,errors}.ts`, `voice/{recognition,synthesis}.ts`, `hooks/useFlow.ts`, `components/{MicButton,ConfirmCard,Dashboard,History,TextFallback}.tsx`, `vite-env.d.ts`, `tests/{parser,flow}.test.ts`.
Changed: `frontend/src/{App.tsx,styles.css}` (rewritten), `main.tsx` (unchanged), `package.json` (scripts: `build`=`vite build`, `typecheck`, `test`), `tsconfig.json` (strict, `.ts` import extensions, `verbatimModuleSyntax`).
The Docker build runs `vite build` only (no type-check) so a typing nit can never block `docker compose up`; run `npm run typecheck` separately.

## Tests executed (sandbox: no browser, no network, no Docker)
| Check | Result |
|---|---|
| `npm test` equivalent: `node --experimental-strip-types --test "tests/*.test.ts"` | **35/35 pass** (14 parser/commands, 21 controller end-to-end with fake mic/speaker/API) |
| `tsc --strict` on `src/` + `tests/` | **clean** (React types shimmed because `@types/react` isn't installed here) |
| Server-render of `App` + 5 components with real React | **11/11 checks ok** (main screen renders with no keys and no speech support) |
| Phase 2 backend unittest subset | 39 pass, 2 skipped (unchanged) |
| Phase 2 `pytest` incl. API tests | previously run by you: 64 pass |

**Not executed:** real `SpeechRecognition`/`speechSynthesis` (need a browser), `vite build`, `npm install` (no lockfile yet — run `npm install` once and commit `package-lock.json`), `docker compose up --build`, a live UI-to-API run, real `@types/react` type-check, mobile layout visual check.

## Browser limitations
- **Speech recognition**: Chrome, Edge, Android Chrome (Safari partial; Firefox none → text fallback). Needs `localhost` or HTTPS. Chrome sends audio to Google's speech service, so it needs internet; "network" errors are explained and nothing is saved.
- **Speech output**: quality depends on installed voices. 🇮🇳 Hindi: `hi-IN` voice. Hinglish (Roman script) is spoken with an `en-IN` voice, falling back to `hi-IN`. If no voice exists the answer stays on screen with a "Dobara sunein" retry.
- TTS needs a prior tap, so the greeting is shown as text and spoken via the 🔊 button.
- iOS Safari: recognition is unreliable; use the text box.

## Known limits of the parser (by design: ask rather than guess)
- "Workdays" is **all-time** (the API has no date filter); "is hafte" is answered as "ab tak".
- One day per entry; no date parsing beyond aaj/kal/parso or the date picker.
- Hindi number words: full 1–99 + sau/hazaar/lakh + dedh/dhai/sadhe; sava/paune and rare spellings trigger a question.
- Frontend mirrors two backend limits for early feedback (₹10,00,000, 24 h). The backend remains the authority and rejects anything invalid.
