// Spreads a short resume over the page so it does not look half empty.
// One dial (0 to 1) grows the text from 11 to 12 pt, the line height from 1.3 to 1.5 and the spacing
// up to 4 times, step by step, and stops just before the resume would spill onto a second page.
// A resume longer than a page is left as it is (the recruiter says more than one page is fine).
(() => {
  const resume = document.querySelector('.resume');
  if (!resume) return;
  const style = getComputedStyle(resume);
  const pad = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  const page = 10 * 96; // an 11 in letter page minus 0.5 in top and bottom margins, in CSS pixels
  // Measure at the printed width (8.5 in page minus 0.75 in sides), whatever the window size is.
  resume.style.width = '8.5in'; resume.style.maxWidth = 'none'; resume.style.boxSizing = 'border-box';
  const used = () => resume.getBoundingClientRect().height - pad;
  const set = t => {
    resume.style.setProperty('--fs', (1 + 0.09 * t).toFixed(3));
    resume.style.setProperty('--lh', (1.3 + 0.2 * t).toFixed(3));
    resume.style.setProperty('--gap', (1 + 3 * t).toFixed(3));
  };
  if (used() >= page * 0.92) { resume.style.width = ''; resume.style.maxWidth = ''; return; }
  let t = 0;
  while (t < 1) {
    set(Math.min(1, t + 0.02));
    if (used() > page * 0.97) { set(t); break; }
    t = Math.min(1, t + 0.02);
  }
  resume.dataset.filled = t.toFixed(2);
  resume.style.width = ''; resume.style.maxWidth = '';
})();
