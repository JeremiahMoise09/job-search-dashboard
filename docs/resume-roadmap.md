# Resume builder roadmap

The plan for turning the resume builder into one button in the Job Search app. Written 2026-12-18. Steps are in order; nothing below "Done" is built yet.

## Done

- **Builder** (`src/resume.js`, `npm run resumes`): picks my true bullets for each job, coverage report, one-page PDF. No AI.
- **"Build resume" link** in each job's details panel opens the tailored resume as a page.
- **Video tools:** `transcribe-video.mjs` (what is said), `capture-frames.mjs` (what is shown), `video-notes.mjs` (both lined up, with text read from each picture by tesseract.js).
- **One video fully read:** "What IT Support Jobs Need in a Resume" (transcript, 73 pictures, notes). Its on-screen help desk list is in `src/resume.js` and `docs/resume-advice.md`.

## Next, in order

1. **Read more videos.** For each video you link: transcribe, capture frames, make notes (about 40 min for a 34-min video, mostly the transcript). Add each "Qualifications for a ..." list as a job family in `src/resume.js`, with the video as its source. Not tested on any video but this one.
2. **Move job families to a data file** (`data/advice/families.json` or `src/families.json`) so a new video adds a family without code changes.
3. **Import my real resume.** You give a .docx or .pdf. Word: the `mammoth` package (what markitdown uses). PDF: Edge or `pdfjs-dist`. Scanned: tesseract.js. The result is a draft `data/resume/profile.json` that you check line by line. Nothing is sent online.
4. **Bullet helper (AI, optional).** For a missing keyword, suggest a rewording of one of my real bullets. Uses a local Ollama model, so no keys and no cost. It never adds a skill I don't have; every suggestion waits for my OK. Needs the Ollama test first.
5. **One click in the app.** Next to each job: "Make resume PDF". It runs the builder for that job, saves the PDF in `data/resumes/`, and shows the coverage and missing keywords in the panel.
6. **Claude Code skill `/resume`.** For the parts that need judgment: "I finished project X" (add its bullets to my profile and rebuild for the jobs it proves me for), "fix the bullets for job 12", "read this video" (runs step 1).
7. **n8n (only if wanted).** When the Daily Scout adds a green job, build its resume automatically. Needs Phase 6 (daily feed) first. The app runs on this PC, so a cloud n8n can't call it directly; not confirmed.

## When to use what (once built)

| You want | Use |
|---|---|
| A resume for one job you're looking at | The button next to that job in the Job Search app |
| Resumes for every green job | `npm run resumes -- --all` |
| You finished a project, or your resume changed | `/resume` in Claude Code |
| Learn from a new recruiter video | `/resume` with the video link |

## Ideas from other repos (read 2026-12-18, copies in `X:\projects\reference-repos`)

- **video-analyzer:** describes each picture with the notes from earlier pictures, then summarizes all of them together with the transcript. A local vision model could do the same for step 1. Its keyframe test is the mean gray-level difference, like ours.
- **PySceneDetect:** an "adaptive" threshold (compared with a rolling average) ignores steady motion like a talking head. That would beat our fixed 12%.
- **screenpipe:** skips unchanged frames with a quick hash before comparing them, and compares at 1/4 size. OCR always runs on the full picture.
- **tesseract.js:** can read only part of a picture (`rectangle`). Reading the left list and the resume separately would stop their lines from mixing.
- **whisperX:** exact word times (needs Python and a GPU). Our whisper-server's `verbose_json` gives words but no times, so cutting 10-second pieces is the simpler way to finer timing.
- **markitdown:** uses `mammoth` for Word files, which also exists for Node (step 3).
- **yt-dlp, PaddleOCR, tesseract (C++), Director:** not needed. yt-dlp downloads videos, PaddleOCR needs Python, Director needs the VideoDB cloud service.
