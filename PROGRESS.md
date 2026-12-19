# Progress

**Next session starts at:** Phase 6, once the n8n Daily Scout saves its jobs here too.

- [x] **Phase 1: Backend.** SQLite storage, import from a folder, small API
- [x] **Phase 2: Page.** Stages, filters, details, notes, follow-ups, alumni message, CSV download
- [x] **Phase 3: Checks.** 17 automated tests, plus a click-through in Chrome on desktop and phone sizes
- [x] **Phase 4: Spreadsheet app.** Excel-style sheets with editable cells, an Excel export and a desktop icon
- [x] **Phase 5: Project highlights.** Jobs my current project was planned from are green and listed first
- [ ] **Phase 6: Daily feed.** n8n saves each morning's leads to the inbox folder
- [x] **Phase 7: Tailored resumes.** Picks my bullets for each job, paste-in posting, coverage report, PDF for every green job (25 tests). Built 8 PDFs on 2026-12-18. My Home Depot bullets and contact details are still placeholders, so none is ready to send.
- [x] **Phase 8: Learn from videos.** Transcript (Whisper), pictures (capture-frames), both lined up with OCR text (video-notes, tesseract.js). Done for three Headless Headhunter videos on 2026-12-18 (IT support, SOC analyst, software engineer intern); on-screen keywords added, including a new software engineer intern family. Three resume groups added the same day (Cybersecurity / IT, Software engineer intern, Machine learning / data science intern), with data science and data analyst lists from the IT support video. Then trained on 9 more public videos (3 per group): SOC passes at 50%, new AI / ML engineer intern family, warnings for hot dogs, numbers, "ML", long bullets and a buried stack; internships get 3 bullets. 634 jobs split 207 / 201 / 226. Frames for all 9 are in data/advice/ (446 pictures). Whisper transcripts and notes saved for 3 of 9 (QX1YxIj-MZM, 7C6u_OM8pOU, 1QlA-yyF7GY). Runs were stopped twice by low memory (Claude Code stops background jobs when RAM is critical). The other 6 were trained from YouTube captions only. scripts/transcribe-batch.mjs finishes them: it pauses below 0.8 GB free, continues at 1.5 GB, and skips finished videos.
- [x] **Phase 9: One-click resumes** (2026-12-18). "Make resume PDF" button, automatic PDFs for green jobs every 30 minutes while the app is open, `/resume` skill. 28 tests; button clicked in the demo app. Not tested: the 30-minute run with real n8n jobs. Steps 2 to 4 of [docs/resume-roadmap.md](docs/resume-roadmap.md) are not built.
- [x] **"What I learned"** checked and published
- [x] **My own background and icon**, kept in the private data folder

## Ideas for later

- [ ] Browser extension that fills in my details on company application sites. I review and submit.
