import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function exitStatus(report, advisory) {
  if (report.errors.length || !report.states.length ||
      report.states.some(s => s.incomplete.some(rule => rule.error))) return 2;
  return !advisory && report.states.some(s => s.violations.length) ? 1 : 0;
}

function wcagLevel(rule) {
  // axe supplies both level tags (wcag21aa) and criterion tags (wcag143).
  for (const tag of rule.tags) {
    const match = /^wcag(?:2|21|22)(a|aa)$/.exec(tag);
    if (match) return match[1].toUpperCase();
  }
  return '';
}

export function summarize(states) {
  const rules = new Map();
  let occurrences = 0;
  for (const state of states) {
    for (const rule of state.violations) {
      if (!rules.has(rule.id)) rules.set(rule.id, { id: rule.id, level: wcagLevel(rule), count: 0, states: 0 });
      const entry = rules.get(rule.id);
      entry.count += rule.nodes.length;
      entry.states++;
      occurrences += rule.nodes.length;
    }
  }
  return {
    affected: states.filter(s => s.violations.length).length,
    review: states.filter(s => s.incomplete.length).length,
    occurrences, rules: Array.from(rules.values()).sort((a, b) => b.count - a.count),
  };
}

// The evidence includes HTML from the scanned site. Always display it as text.
function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function levelLabel(level) {
  return `<span class="level">${level ? 'Level ' + level : 'Unclassified'}</span>`;
}

function finding(rule, violation) {
  const level = wcagLevel(rule);
  const criteria = rule.tags.flatMap(tag => {
    const match = /^wcag(\d)(\d)(\d+)$/.exec(tag);
    return match ? [match.slice(1).join('.')] : [];
  });
  const help = rule.helpUrl.startsWith('https://') ?
    `<a href="${escape(rule.helpUrl)}" rel="noreferrer">Rule guidance</a>` : '';
  return `<details class="finding" data-level="${level}" data-count="${rule.nodes.length}"${violation ? ` data-violation="${escape(rule.id)}"` : ''}>
    <summary><b>${escape(rule.id)}</b> ${levelLabel(level)} · ${rule.nodes.length} element${rule.nodes.length === 1 ? '' : 's'} · ${escape(rule.impact || 'Review')}</summary>
    <p>${escape(rule.help)} · WCAG ${criteria.join(', ')} · ${help}</p>
    <ol>${rule.nodes.map(node => `<li>
      <code>${escape(node.target.join(' > '))}</code>
      <pre>${escape(node.html)}</pre>
      <pre class="reason">${escape(node.failureSummary || 'Inspect this element manually.')}</pre>
    </li>`).join('')}</ol>
  </details>`;
}

function screen(s, image) {
  const count = s.violations.reduce((sum, rule) => sum + rule.nodes.length, 0);
  return `<details class="screen" data-role="${escape(s.role)}">
    <summary>
      <span class="screen-name">${escape(s.state)}</span>
      <span class="role">${escape(s.role)}</span>
      <span class="flagged${count ? ' issue' : ''}">${count} flagged</span>
      <span class="muted review-count">${s.incomplete.length} to review</span>
    </summary>
    <div class="body">
      <div class="location"><code>${escape(s.url)}</code> · ${s.viewport.width} × ${s.viewport.height}</div>
      ${image ? `<details class="capture"><summary>View full-page screenshot</summary>
        <img loading="lazy" src="data:image/jpeg;base64,${image.toString('base64')}" alt="${escape(s.state)} as ${escape(s.role)}">
      </details>` : ''}
      <h3>Violations</h3>
      <p class="no-violations"${count ? ' hidden' : ''}>No automated violations detected for this selection.</p>
      ${s.violations.map(rule => finding(rule, true)).join('')}
      <h3 class="review-heading"${s.incomplete.length ? '' : ' hidden'}>Needs human review</h3>
      ${s.incomplete.map(rule => finding(rule, false)).join('')}
    </div>
  </details>`;
}

export async function render(report, images = []) {
  const { states, errors, baseURL, standard, axeVersion, chromiumVersion } = report;
  const { affected, occurrences, rules, review } = summarize(states);
  const roles = new Set(states.map(s => s.role));
  const template = await readFile(new URL('./report.html', import.meta.url), 'utf8');
  return template.replace('<!-- results -->', () => `
    <header>
      <div class="wrap">
        <div class="top"><b>PrePurchasing</b><span>${escape(standard)}</span></div>
        <h1>Accessibility review</h1>
        <p>${escape(baseURL || 'Sandbox unavailable')} · ${escape(report.startedAt.replace('T', ' ').slice(0, 16))} UTC
          · axe ${escape(axeVersion)} · Chromium ${escape(chromiumVersion || 'unavailable')}</p>
      </div>
    </header>
    <main class="wrap">
      ${errors.length ? `<section class="errors"><h2>Incomplete scan</h2>
        ${errors.map(e => `<details><summary>${escape([e.role, e.journey, e.state].filter(Boolean).join(' · '))}</summary>
          <pre>${escape(e.message)}</pre></details>`).join('')}</section>` : ''}
      <div class="overview">
        <fieldset id="levels" aria-describedby="level-hint">
          <legend>WCAG level</legend>
          <div class="levels">
            ${['', 'A', 'AA'].map(level => {
              const count = rules.filter(r => !level || r.level === level).reduce((sum, r) => sum + r.count, 0);
              return `<label><input type="radio" name="level" value="${level}"${level ? '' : ' checked'}>
                ${level ? 'Level ' + level : 'All levels'} <b>${count}</b></label>`;
            }).join('')}
            <span class="muted" id="level-hint">Flagged occurrences across all roles. Use All levels for the full AA target.</span>
          </div>
        </fieldset>
        <div class="metrics">
          <div><b>${states.length}</b>States scanned</div>
          <div><b id="affected">${affected}</b>With violations</div>
          <div><b id="rule-count">${rules.length}</b>Distinct rules violated</div>
          <div><b id="occurrences">${occurrences}</b>Element occurrences</div>
        </div>
      </div>
      <p>Occurrences count each flagged element per rule and state. Shared controls can appear more than once.
        <span id="review">${review}</span> states need human review. Automated checks alone cannot establish conformance.</p>
      ${rules.length ? `<section><h2>Violations by rule</h2>
        <p id="rule-hint">Choose a rule to filter screens and highlight matching findings. Counts include repeats.</p>
        <p id="no-rules" hidden>No automated violations detected at this level.</p>
        <div class="rules">${rules.map(r => `<button type="button" data-rule="${escape(r.id)}" data-level="${r.level}" data-count="${r.count}" aria-pressed="false">
          <span>${escape(r.id)}</span>${levelLabel(r.level)}<span class="track"><span style="width:${100 * r.count / rules[0].count}%"></span></span>
          <strong>${r.count}</strong><small>${r.states} state${r.states === 1 ? '' : 's'}</small>
        </button>`).join('')}</div>
      </section>` : ''}
      <section>
        <div class="filters">
          <h2>Screens</h2>
          <label>Role <select id="role"><option value="">All roles</option>
            ${Array.from(roles, role => `<option>${escape(role)}</option>`).join('')}
          </select></label>
          <label>Show <select id="kind"><option value="">All results</option>
            <option value="issue">With violations</option><option value="review">Needs human review</option>
            <option value="clear">No violations detected</option></select></label>
          <button type="button" id="clear">Reset filters</button>
        </div>
        <p id="status" role="status"></p>
        <div id="screens">${states.map((s, i) => screen(s, images[i])).join('')}</div>
      </section>
      <footer>Check keyboard reachability, focus order and visibility, screen reader announcements, text at 200% zoom and reflow at 320 CSS pixels by hand.</footer>
    </main>`);
}

export async function writeReport(report, images, output) {
  const summary = summarize(report.states);
  const { affected, occurrences, rules } = summary;
  await mkdir(output, { recursive: true });
  await writeFile(join(output, 'results.json'), JSON.stringify({ ...report, summary }, null, 2) + '\n');
  await writeFile(join(output, 'index.html'), await render(report, images));
  // Keep the original smoke check's JSON array available for existing consumers.
  const legacy = report.states.map(({ state, url, violations }) => ({ state, url, violations }));
  await writeFile(new URL('./axe-results.json', import.meta.url), JSON.stringify(legacy, null, 2) + '\n');
  console.log(`\n${affected} of ${report.states.length} states with violations · ${rules.length} rules · ${occurrences} occurrences · ${report.errors.length} scan errors`);
  console.log('Report: ' + join(output, 'index.html'));
}
