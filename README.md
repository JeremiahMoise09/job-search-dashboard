# Job Search Dashboard

An app that works like a spreadsheet and keeps every job and internship I find in one place, from the day I find it to an offer. It runs on my own PC and my data stays there.

![The dashboard with sample jobs](screenshots/01-dashboard.png)

> The screenshots use made-up jobs.

## The problem

I have n8n workflows that email me jobs every morning. The emails pile up, and they don't show me what I already applied to or who I need to follow up with.

## What it does

- **Collects leads by itself.** n8n, which is the tool that runs my job searches, saves the jobs to a folder and the dashboard picks them up.
- **Removes repeats.** The same job from two websites shows up once.
- **Works like a spreadsheet.** Sheets for jobs, internships and my applications. I can type in cells, sort, filter, resize columns and undo.
- **Opens in Excel.** One button makes a real .xlsx file with filters, links, dates and a summary sheet. It is a copy, so changes made in Excel don't come back to the app.
- **Highlights jobs for my current project.** I plan my portfolio projects from real job postings. Those jobs turn green and go to the top with how far along the project is, that way I know what to apply to when it's done.
- **Tracks each status.** New, To apply, Applied, Interview, Offer and Closed.
- **Reminds me to follow up.** Marking a job as applied sets a follow-up for one week later.
- **Flags graduation dates.** Internships that need a later graduation date are hidden until I ask for them.
- **Helps me reach alumni.** Each job links to a LinkedIn search for people from my schools and drafts a short message. I send it myself.
- **Takes jobs by hand.** I can paste a link from LinkedIn or anywhere else.
- **Builds a resume for each job.** It picks my own bullet points that cover the most keywords for the job's family. Each job is put in one of three resume groups (Cybersecurity / IT, Software engineer intern, Machine learning / data science intern), shown in the **Resume group** column. The families are help desk, SOC analyst, software engineer intern, data analyst, data science intern and AI / ML engineer intern, trained on 12 recruiter videos and the posting I paste in. It follows a recruiter's rules: no skills section, keywords inside bullets, 75% coverage. It lists what is missing instead of making anything up. The **Make resume PDF** button saves and opens one job's PDF, and while the app is open it makes PDFs on its own every 30 minutes for green jobs that have none. `npm run resumes` saves a PDF for every green job whose project is done. See [docs/resume-advice.md](docs/resume-advice.md).

It does not scrape LinkedIn or send applications for me.

## How it works

```
n8n workflows  ->  JSON files in a folder  ->  Node.js server  ->  SQLite  ->  web page
```

| Part | What it does |
|---|---|
| `server.js` | Starts everything |
| `src/leads.js` | Cleans each lead and spots repeats |
| `src/inbox.js` | Imports the files from n8n |
| `src/projects.js` | Finds which jobs each portfolio project was planned from |
| `src/store.js` | Reads and writes the SQLite database |
| `src/xlsx.js` | Builds the Excel file |
| `src/resume.js` | Picks bullet points and lays out a resume for one job |
| `src/resume-files.js` | Saves one job's resume as HTML, PDF (Edge) and a report; builds missing ones |
| `scripts/build-resumes.mjs` | Saves resumes for the green jobs from the command line |
| `scripts/transcribe-video.mjs` | Opens a YouTube video in its own Edge window and writes down what is said with a local Whisper server |
| `scripts/capture-frames.mjs` | Saves a picture each time a YouTube video's screen changes, so what is shown (like a resume) can be read |
| `scripts/video-notes.mjs` | Lines up each captured picture with what was said while it was on screen, plus the text read from it (tesseract.js) |
| `src/http.js` | The API and web server |
| `public/` | The app itself, in plain HTML, CSS and JavaScript |
| `public/sheets.js` | The sheets and columns, shared by the app and the Excel file |
| `test/` | Automated tests |

It uses only what comes with Node.js, so there are no packages to install.

## Security choices

- The server only listens on `127.0.0.1`, so other devices can't reach it.
- It checks the address of every request, which blocks other websites from reading the data.
- Job text is always shown as plain text, so a posting can't run code on the page.
- Only `http` and `https` links are accepted.
- Real job data and settings are kept out of Git.

## Try it

Needs [Node.js](https://nodejs.org) 24 or newer.

```powershell
git clone https://github.com/JeremiahMoise09/job-search-dashboard.git
cd job-search-dashboard
node server.js --demo     # made-up jobs, nothing is saved
```

Then open <http://localhost:4170>. To use it for real, run `node server.js`. On Windows, `start-dashboard.cmd` opens it in its own window, and `scripts/add-desktop-shortcut.ps1` adds a desktop icon. To change the folders it reads from, copy `.env.example` to `.env`.

Run the tests with `npm test`.

To transcribe a video (for example a recruiter's advice), start [whisper.cpp](https://github.com/ggml-org/whisper.cpp)'s `whisper-server` on port 8178, then run `node scripts/transcribe-video.mjs <video id> <output file>`. It records only that video's sound, not other apps, and nothing plays out loud. It takes as long as the video.

To see what a video shows, run `node scripts/capture-frames.mjs <video id> <folder>`. It opens the video muted, jumps through it every 4 seconds (`--every 5` to change), and saves a full-size JPEG only when the picture changed (`--change 0.12` = 12%). A 34-minute video took about 4 minutes. Then `node scripts/video-notes.mjs <folder> <transcript file>` writes `video-notes.md` in that folder: for each picture, what was said and the new text on screen. Reading 73 pictures took about 3 minutes the first time; the text is cached. This is the only script that needs `npm install` (for tesseract.js); the app itself still uses no packages.

For resumes, copy `sample/resume-profile.json` to `data/resume/profile.json` and write your own true bullet points. Then use **Build resume** or **Make resume PDF** on a job, or `npm run resumes` (add `-- --all` to include projects still in progress).

### File format

Any tool can add leads by saving a file like this in the inbox folder:

```json
{
  "kind": "job",
  "source": "My workflow",
  "items": [
    { "title": "Help Desk Technician", "company": "Example Co", "city": "Miami, FL", "url": "https://example.com/job" }
  ]
}
```

## What I learned

The first version of this worked, but it wasn't how I pictured it. I wanted something that opens in order like Excel, so I had it changed into a spreadsheet with its own icon on my desktop. Next time I would decide how I want to use an app before building it.

I also learned that the same job gets posted in a lot of places. The company name isn't always written the same way either, so the app compares the company, job title and city to find the repeats.

In addition, the fine print matters. I graduate in spring 2027, and some summer 2027 internships only take students who graduate later. I can't use those, so the app hides them unless I ask to see them.

Also, an AI step can stop working when the credits run out. It happened to me while testing, so the internship workflow still sends my jobs without the AI.

## How it was made

I planned this around my own job search and built it with help from Claude Code.
