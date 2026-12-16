# Job Search Dashboard

A spreadsheet-style app for every job and internship lead, from "found it" to "got an offer". It runs on my own PC and my data never leaves it.

![The dashboard with sample jobs](screenshots/01-dashboard.png)

> The screenshots use made-up jobs.

## The problem

My n8n workflows email me job leads every morning. Emails are easy to lose, and they don't show what I already applied to or who I need to follow up with.

## What it does

- **Collects leads by itself.** n8n saves each morning's jobs to a folder, and the dashboard picks them up.
- **Removes repeats.** The same job from two websites shows up once.
- **Works like a spreadsheet.** Sheets for jobs, internships and my applications. I can type in cells, sort, filter, resize columns and undo.
- **Opens in Excel.** One button makes a real .xlsx file with filters, links, dates and a summary sheet. It is a copy, so changes made in Excel don't come back to the app.
- **Highlights jobs for my current project.** My portfolio projects are planned from real postings. Those jobs turn green and move to the top, with how far along the project is, so I know what to apply to when it is ready.
- **Tracks each status.** New, To apply, Applied, Interview, Offer and Closed.
- **Reminds me to follow up.** Marking a job as applied sets a follow-up for one week later.
- **Flags graduation dates.** Internships that need a later graduation date are hidden until I ask for them.
- **Helps me reach alumni.** Each job links to a LinkedIn search for people from my schools and drafts a short message. I send it myself.
- **Takes jobs by hand.** I can paste a link from LinkedIn or anywhere else.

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

_Coming soon._

## How it was made

I planned this around my own job search and built it with help from Claude Code.
