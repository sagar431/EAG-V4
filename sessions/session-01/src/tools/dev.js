// Developer workflow tools: time, cron, git, semver, chmod, user agent, browser and keyboard.
import { h, debounce, copyText } from '../ui/dom.js';
import { inputPane, output, errorBox, options, input, button, checkbox, select, dataTable, notice, kvTable, field, textarea, segmented, copyChips } from '../ui/components.js';
import * as DV from '../lib/dev.js';
import * as TM from '../lib/time.js';
import * as REF from '../lib/reference.js';
import { parseGitHubUrl } from '../lib/web.js';

function timestampTool(id, name, description, popular) {
  return {
    id, name, category: 'Developer', tags: [], description, popular, keywords: 'unix epoch timestamp date iso 8601 timezone convert milliseconds',
    render(root, ctx) {
      const err = errorBox();
      const out = h('div');
      const nowEl = h('div.now.mono');
      const zones = TM.allZones();
      const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const zone = select(zones, { value: zones.includes(localZone) ? localZone : 'UTC', onchange: () => run(), label: 'Time zone' });
      const unit = select([['auto', 'Auto-detect'], ['s', 'Seconds'], ['ms', 'Milliseconds'], ['us', 'Microseconds'], ['ns', 'Nanoseconds']], { onchange: () => run(), label: 'Unit' });
      const q = input({ value: ctx.input ?? String(Math.floor(Date.now() / 1000)), mono: true, placeholder: '1718000000, 1718000000000, 2024-06-10T08:00:00Z, now…', oninput: debounce(() => run(), 120), label: 'Timestamp or date' });
      q.classList.add('wide');
      let paused = false;
      const tick = () => {
        if (!root.isConnected) return;
        if (!paused) {
          const n = Date.now();
          nowEl.replaceChildren(h('span', 'Now: '), h('button.chip.mono', { type: 'button', title: 'Copy seconds', onclick: () => copyText(String(Math.floor(n / 1000))) }, String(Math.floor(n / 1000))), h('button.chip.mono', { type: 'button', title: 'Copy milliseconds', onclick: () => copyText(String(n)) }, String(n)));
        }
        setTimeout(tick, 1000);
      };
      function run() {
        if (!q.value.trim()) { out.replaceChildren(); err.clear(); return; }
        try {
          const { date, detectedUnit } = TM.parseTimeInput(q.value, unit.value);
          const f = TM.timeFormats(date, zone.value);
          err.clear();
          const zoneRows = TM.COMMON_ZONES.map((z) => ({ zone: z, time: TM.formatInZone(date, z).iso }));
          out.replaceChildren(
            detectedUnit ? notice(`Interpreted as ${{ s: 'seconds', ms: 'milliseconds', us: 'microseconds', ns: 'nanoseconds' }[detectedUnit]} since 1970-01-01 UTC.`) : null,
            kvTable([['Unix seconds', f.unixSeconds], ['Unix milliseconds', f.unixMilliseconds], ['ISO 8601 (UTC)', f.iso8601Utc], [`ISO 8601 (${zone.value})`, f.iso8601Zone], ['Readable', f.readable], ['Relative', f.relative], ['RFC 2822', f.rfc2822], ['SQL timestamp (UTC)', f.sqlTimestamp], ['ISO week', f.isoWeek], ['Day of year', f.dayOfYear], ['Excel serial date', f.excelSerial]]),
            h('details', h('summary', 'Same moment in other time zones'), dataTable([{ key: 'zone', label: 'Zone' }, { key: 'time', label: 'Local time' }], zoneRows)),
          );
        } catch (e) { err.show(e.message); out.replaceChildren(); }
      }
      root.append(nowEl, field('Timestamp or date', q), options(unit, zone, button('Now', () => { q.value = String(Math.floor(Date.now() / 1000)); run(); }, { kind: 'ghost' }), button('Pause clock', (e) => { paused = !paused; e.currentTarget.querySelector('span').textContent = paused ? 'Resume clock' : 'Pause clock'; }, { kind: 'ghost' })), err, out);
      tick();
      run();
    },
  };
}

export default [
  timestampTool('timestamp-converter', 'Timestamp Converter', 'Unix time, ISO 8601 and time zones', true),
  {
    id: 'unix-timestamp', name: 'Unix Timestamp', category: 'Developer', tags: [], description: 'Current epoch time and conversions', keywords: 'unix epoch now current time seconds milliseconds date difference',
    render(root) {
      const big = h('div.big-clock.mono');
      const info = h('div');
      const tick = () => {
        if (!root.isConnected) return;
        const n = Date.now();
        big.textContent = String(Math.floor(n / 1000));
        info.replaceChildren(kvTable([['Milliseconds', String(n)], ['ISO 8601 (UTC)', new Date(n).toISOString()], ['Local', new Date(n).toString()]]));
        setTimeout(tick, 250);
      };
      const toDate = input({ type: 'datetime-local', label: 'Date and time' });
      const toOut = h('div');
      toDate.addEventListener('input', () => {
        const d = new Date(toDate.value);
        toOut.replaceChildren(Number.isNaN(d.getTime()) ? '' : copyChips([String(Math.floor(d.getTime() / 1000)), String(d.getTime()), d.toISOString()]));
      });
      const a = input({ type: 'datetime-local', label: 'From' });
      const b = input({ type: 'datetime-local', label: 'To' });
      const diffOut = h('div');
      const diff = () => {
        const x = new Date(a.value); const y = new Date(b.value);
        if (Number.isNaN(x.getTime()) || Number.isNaN(y.getTime())) { diffOut.replaceChildren(); return; }
        const d = TM.dateDiff(x, y);
        diffOut.replaceChildren(h('div.status', `${d.days} days, ${d.hours} h, ${d.minutes} min, ${d.seconds} s · ${d.totalSeconds.toLocaleString()} seconds · ${d.totalDays} days`));
      };
      a.addEventListener('input', diff); b.addEventListener('input', diff);
      root.append(h('div.center', big, button('', () => copyText(big.textContent), { iconName: 'copy', kind: 'ghost', title: 'Copy' })), info,
        h('h3', 'Date → timestamp'), toDate, toOut,
        h('h3', 'Difference between two dates'), h('div.row', a, b), diffOut,
        h('details', h('summary', 'Snippets: current timestamp in other languages'), dataTable(['Language', 'Code'], [
          ['JavaScript', 'Math.floor(Date.now() / 1000)'], ['Python', 'import time; int(time.time())'], ['Go', 'time.Now().Unix()'], ['Java', 'Instant.now().getEpochSecond()'],
          ['PHP', 'time()'], ['Ruby', 'Time.now.to_i'], ['Rust', 'SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs()'], ['Bash', 'date +%s'], ['PostgreSQL', 'SELECT EXTRACT(EPOCH FROM now())::bigint;'], ['MySQL', 'SELECT UNIX_TIMESTAMP();'],
        ].map(([l, c]) => ({ Language: l, Code: c })))));
      tick();
    },
  },
  {
    id: 'cron-helper', name: 'Cron Expression Helper', category: 'Developer', tags: [], description: 'Explain cron schedules and preview next runs', keywords: 'cron crontab schedule explain next run',
    render(root, ctx) {
      const err = errorBox();
      const out = h('div');
      const q = input({ value: ctx.input ?? '*/15 9-17 * * 1-5', mono: true, oninput: debounce(() => run(), 120), placeholder: 'm h dom mon dow', label: 'Cron expression' });
      q.classList.add('wide');
      const tz = segmented([['local', 'Local time'], ['utc', 'UTC']], { value: 'local', onchange: () => run() });
      const presets = [['* * * * *', 'Every minute'], ['*/5 * * * *', 'Every 5 minutes'], ['0 * * * *', 'Hourly'], ['0 0 * * *', 'Daily at midnight'], ['30 9 * * 1-5', 'Weekdays 09:30'], ['0 0 * * 0', 'Weekly on Sunday'], ['0 0 1 * *', 'Monthly'], ['0 0 1 1 *', 'Yearly'], ['0 22 * * 5', 'Fridays 22:00'], ['0 */6 * * *', 'Every 6 hours']];
      function run() {
        try {
          const desc = DV.describeCron(q.value);
          const runs = DV.nextRuns(q.value, 10, new Date(), { utc: tz.value === 'utc' });
          const { parts } = DV.parseCron(q.value);
          err.clear();
          out.replaceChildren(
            h('div.status.ok', desc),
            h('div.cron-parts', ['Minute', 'Hour', 'Day of month', 'Month', 'Day of week'].map((n, i) => h('div', h('code', parts[i]), h('span', n)))),
            h('h3', 'Next 10 runs'),
            dataTable([{ key: 'n', label: '#' }, { key: 't', label: tz.value === 'utc' ? 'UTC' : 'Local time' }, { key: 'rel', label: 'In' }], runs.map((d, i) => ({ n: i + 1, t: tz.value === 'utc' ? d.toISOString().replace('T', ' ').slice(0, 16) : d.toLocaleString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }), rel: TM.relativeTime(d) }))),
          );
        } catch (e) { err.show(e.message); out.replaceChildren(); }
      }
      root.append(field('Cron expression', q, 'Five fields: minute hour day-of-month month day-of-week. Supports *, ranges, lists, steps, names (MON, JAN) and @daily-style macros.'), tz,
        h('div.chips', presets.map(([e, l]) => h('button.chip', { type: 'button', title: e, onclick: () => { q.value = e; run(); } }, l))), err, out);
      run();
    },
  },
  {
    id: 'git-commands', name: 'Git Command Reference', category: 'Reference', tags: [], description: 'Everyday git commands, with undo recipes', keywords: 'git commands cheat sheet undo reset revert rebase',
    render(root) {
      const q = input({ placeholder: 'Search, e.g. undo, branch, stash…', oninput: () => draw() });
      const list = h('div');
      function draw() {
        const t = q.value.toLowerCase();
        const groups = {};
        for (const c of REF.GIT_COMMANDS.filter((x) => !t || `${x.group} ${x.command} ${x.description}`.toLowerCase().includes(t))) (groups[c.group] ??= []).push(c);
        list.replaceChildren(...Object.entries(groups).map(([g, items]) => h('div', h('h3', g), ...items.map((c) => h('div.cmd-row', h('code.mono', c.command), h('span', c.description), button('', () => copyText(c.command), { iconName: 'copy', kind: 'ghost', title: 'Copy' }))))));
      }
      root.append(q, notice('Commands that rewrite history (reset, rebase, amend, force push) are safe only on commits you have not shared.', 'warn'), list);
      draw();
    },
  },
  {
    id: 'ascii-table', name: 'ASCII Table', category: 'Reference', tags: [], description: 'All 128 ASCII characters with decimal, hex, octal and binary', keywords: 'ascii table characters codes control',
    render(root) {
      const q = input({ placeholder: 'Find a character or code…', oninput: () => draw() });
      const ctrl = checkbox('Show control characters', { checked: true, onchange: () => draw() });
      const list = h('div');
      function draw() {
        const t = q.value.trim();
        const rows = REF.ASCII_TABLE.filter((r) => (ctrl.input.checked || !r.control) && (!t || r.char === t || String(r.dec) === t || r.hex.toLowerCase() === t.toLowerCase().replace(/^0x/, '') || r.char.toLowerCase() === t.toLowerCase()));
        list.replaceChildren(dataTable([{ key: 'dec', label: 'Dec' }, { key: 'hex', label: 'Hex' }, { key: 'oct', label: 'Oct' }, { key: 'bin', label: 'Binary' }, { key: 'char', label: 'Char', render: (r) => h(r.control ? 'span.ctrl' : 'strong', r.char) }, { key: 'html', label: 'HTML' }], rows));
      }
      root.append(options(q, ctrl), list);
      draw();
    },
  },
  {
    id: 'gitignore-generator', name: 'Gitignore Generator', category: 'Developer', tags: [], description: 'Combine templates for Node, Python, Go, Rust, Next.js, IDEs and OSes', keywords: 'gitignore generate template node python',
    render(root) {
      const out = output({ rows: 16, label: '.gitignore', filename: '.gitignore' });
      const selected = new Set(['Node', 'macOS', 'VS Code', 'Logs & secrets']);
      const chips = h('div.chips');
      const draw = () => {
        chips.replaceChildren(...Object.keys(REF.GITIGNORE_TEMPLATES).map((n) => h(`button.chip${selected.has(n) ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(selected.has(n)), onclick: () => { selected.has(n) ? selected.delete(n) : selected.add(n); draw(); } }, n)));
        out.set(REF.buildGitignore([...selected]));
      };
      root.append(h('p.hint', 'Choose the templates for your project.'), chips, out);
      draw();
    },
  },
  {
    id: 'conventional-commit', name: 'Conventional Commit Builder', category: 'Developer', tags: [], description: 'Well-formed commit messages with type, scope and breaking changes', keywords: 'conventional commits message builder semantic',
    render(root) {
      const out = output({ rows: 8, label: 'Commit message', filename: 'COMMIT_EDITMSG' });
      const err = errorBox();
      const warn = h('div');
      const type = select(DV.COMMIT_TYPES.map(([t, d]) => [t, `${t} — ${d}`]), { value: 'feat', onchange: () => run(), label: 'Type' });
      const scope = input({ placeholder: 'api, ui, auth (optional)', oninput: debounce(() => run(), 100), label: 'Scope' });
      const subject = input({ value: 'Add dark mode toggle to settings', placeholder: 'Short imperative description', oninput: debounce(() => run(), 100), label: 'Description' });
      subject.classList.add('wide');
      const body = textarea({ rows: 4, mono: false, placeholder: 'Why is this change needed? (optional)', oninput: debounce(() => run(), 150), label: 'Body' });
      const breaking = checkbox('Breaking change', { onchange: () => run() });
      const breakingDesc = input({ placeholder: 'What breaks and how to migrate', oninput: debounce(() => run(), 100), label: 'Breaking change description' });
      const issues = input({ placeholder: '#123, PROJ-45', oninput: debounce(() => run(), 100), label: 'Issues' });
      function run() {
        try {
          const r = DV.buildCommit({ type: type.value, scope: scope.value, subject: subject.value, body: body.value, breaking: breaking.input.checked, breakingDescription: breakingDesc.value, issues: issues.value });
          out.set(r.message);
          warn.replaceChildren(...r.warnings.map((w) => notice(w, 'warn')));
          err.clear();
        } catch (e) { out.set(''); err.show(e.message); }
      }
      root.append(h('div.form-grid', field('Type', type), field('Scope', scope), field('Description', subject)), field('Body', body), breaking, field('Breaking change details', breakingDesc), field('Related issues', issues), err, warn, out,
        options(button('Copy git commit command', () => copyText(`git commit -m ${JSON.stringify(out.get().split('\n\n')[0])}${out.get().split('\n\n').slice(1).map((p) => ` -m ${JSON.stringify(p)}`).join('')}`), { kind: 'ghost', iconName: 'copy' })));
      run();
    },
  },
  {
    id: 'git-branch-name', name: 'Git Branch Name Generator', category: 'Developer', tags: [], description: 'Clean branch names from a ticket and description', keywords: 'git branch name generator jira ticket slug',
    render(root) {
      const out = h('div');
      const err = errorBox();
      const type = select(['feature', 'fix', 'bugfix', 'hotfix', 'chore', 'docs', 'refactor', 'test', 'release', ['', '(none)']], { value: 'feature', onchange: () => run(), label: 'Prefix' });
      const ticket = input({ value: 'DEV-142', placeholder: 'PROJ-123', oninput: debounce(() => run(), 100), label: 'Ticket' });
      const desc = input({ value: 'Add OAuth login with Google & GitHub', placeholder: 'What the branch does', oninput: debounce(() => run(), 100), label: 'Description' });
      desc.classList.add('wide');
      const sep = select([['/', 'feature/…'], ['-', 'feature-…']], { onchange: () => run(), label: 'Separator' });
      const lower = checkbox('Lowercase ticket', { onchange: () => run() });
      const max = input({ type: 'number', value: '60', min: 20, max: 120, oninput: debounce(() => run(), 100), label: 'Max length' });
      max.classList.add('narrow');
      function run() {
        try {
          const name = DV.branchName({ type: type.value, ticket: ticket.value, description: desc.value, separator: sep.value, lowercaseTicket: lower.input.checked, maxLength: Number(max.value) || 60 });
          err.clear();
          out.replaceChildren(copyChips([name, `git switch -c ${name}`, `git push -u origin ${name}`]));
        } catch (e) { err.show(e.message); out.replaceChildren(); }
      }
      root.append(h('div.form-grid', field('Prefix', type), field('Ticket', ticket), field('Description', desc)), options(sep, lower, h('label.inline', h('span', 'Max length'), max)), err, out);
      run();
    },
  },
  {
    id: 'semver-calculator', name: 'SemVer Calculator', category: 'Developer', tags: [], description: 'Parse, compare and bump versions; check npm ranges', keywords: 'semver version bump compare npm range caret tilde',
    render(root) {
      const err = errorBox();
      const out = h('div');
      const ver = input({ value: '1.4.2-beta.3', mono: true, oninput: debounce(() => run(), 100), label: 'Version' });
      const other = input({ value: '1.4.2', mono: true, oninput: debounce(() => run(), 100), label: 'Compare with' });
      const range = input({ value: '^1.2.0 || ~2.0.1', mono: true, oninput: debounce(() => run(), 100), label: 'Range' });
      range.classList.add('wide');
      const preid = input({ value: 'beta', placeholder: 'rc, beta…', oninput: debounce(() => run(), 100), label: 'Pre-release id' });
      const list = textarea({ rows: 3, value: '1.0.0, 1.2.9, 1.9.0, 2.0.0, 2.0.5, 2.1.0', label: 'Versions', oninput: debounce(() => run(), 150) });
      function run() {
        try {
          const v = ver.value.trim();
          DV.parseSemver(v);
          const bumps = ['major', 'minor', 'patch', 'premajor', 'preminor', 'prepatch', 'prerelease'].map((t) => [t, DV.bumpSemver(v, t, preid.value.trim())]);
          let cmp = '';
          if (other.value.trim()) {
            const c = DV.compareSemver(v, other.value.trim());
            cmp = `${v} ${c < 0 ? '<' : c > 0 ? '>' : '='} ${other.value.trim()}`;
          }
          const versions = list.value.split(/[\s,]+/).filter(Boolean);
          const sat = range.value.trim() ? versions.map((x) => { let ok; try { ok = DV.satisfies(x, range.value); } catch { ok = null; } return { version: x, ok }; }) : [];
          err.clear();
          out.replaceChildren(
            cmp ? h('div.status', cmp) : null,
            h('h3', 'Next versions'), kvTable(bumps),
            range.value.trim() ? h('div', h('h3', 'Range check'), kvTable([['Normalized', DV.explainRange(range.value)], [`${v} satisfies`, DV.satisfies(v, range.value) ? 'Yes' : 'No'], ['Highest match', DV.maxSatisfying(versions, range.value) ?? 'None']], { copyable: false }),
              h('div.chips', sat.map((s) => h(`span.chip${s.ok ? '.on' : ''}`, `${s.ok ? '✓' : '✗'} ${s.version}`)))) : null,
          );
        } catch (e) { err.show(e.message); out.replaceChildren(); }
      }
      root.append(h('div.form-grid', field('Version', ver), field('Compare with', other), field('Pre-release id', preid)), field('npm range', range, 'Supports ^, ~, x-ranges, hyphen ranges (1.2 - 2.3), comparators and ||.'), field('Versions to test against the range', list), err, out);
      run();
    },
  },
  {
    id: 'semver-parser', name: 'SemVer Parser', category: 'Developer', tags: [], description: 'Major, minor, patch, pre-release and build parts', keywords: 'semver parse version parts',
    render(root, ctx) {
      const err = errorBox();
      const out = h('div');
      const q = input({ value: ctx.input ?? 'v2.13.0-rc.1+build.20250310', mono: true, oninput: debounce(() => run(), 100), label: 'Version' });
      q.classList.add('wide');
      function run() {
        try {
          const s = DV.parseSemver(q.value);
          err.clear();
          out.replaceChildren(h('div.status.ok', `✓ Valid semantic version: ${s.version}`), kvTable([['Major', s.major], ['Minor', s.minor], ['Patch', s.patch], ['Pre-release', s.prerelease.join('.') || '—'], ['Build metadata', s.build.join('.') || '—'], ['Stable release', s.prerelease.length || s.major === 0 ? 'No' : 'Yes']]),
            s.major === 0 ? notice('Major version 0 is for initial development; anything may change.', 'warn') : null);
        } catch (e) { err.show(e.message); out.replaceChildren(); }
      }
      root.append(q, err, out);
      run();
    },
  },
  {
    id: 'github-url-parser', name: 'GitHub URL Parser', category: 'Developer', tags: [], description: 'Owner, repo, branch and path, plus raw, clone and ZIP links', keywords: 'github url parse raw clone zip ssh',
    render(root, ctx) {
      const err = errorBox();
      const out = h('div');
      const q = input({ value: ctx.input ?? 'https://github.com/vercel/next.js/blob/canary/packages/next/package.json', mono: true, oninput: debounce(() => run(), 120), label: 'GitHub URL' });
      q.classList.add('wide');
      function run() {
        try {
          const g = parseGitHubUrl(q.value);
          err.clear();
          out.replaceChildren(kvTable([['Owner', g.owner], ['Repository', g.repo], ['Type', g.type], ['Branch / ref', g.ref], ['Path', g.path], ['Number', g.number], ['Web URL', g.webUrl], ['Raw file', g.rawUrl], ['Blob URL', g.blobUrl], ['File history', g.historyUrl], ['Tree URL', g.treeUrl], ['Issue / PR', g.itemUrl], ['HTTPS clone', g.httpsClone], ['SSH clone', g.sshClone], ['GitHub CLI', g.ghClone], ['ZIP download', g.zipUrl], ['REST API', g.apiUrl]]));
        } catch (e) { err.show(e.message); out.replaceChildren(); }
      }
      root.append(q, err, out);
      run();
    },
  },
  {
    id: 'chmod-calculator', name: 'chmod Calculator', category: 'Developer', tags: [], description: 'Unix permissions: checkboxes, octal, symbolic and umask', keywords: 'chmod permissions unix octal 755 644 rwx umask',
    render(root, ctx) {
      const err = errorBox();
      const octal = input({ value: ctx.input ?? '755', mono: true, oninput: debounce(() => fromOctal(), 100), label: 'Octal' });
      octal.classList.add('narrow');
      const symbolic = input({ value: '', mono: true, oninput: debounce(() => fromSym(), 100), label: 'Symbolic' });
      const grid = h('table.perm-grid');
      const cmd = h('div');
      const umask = input({ value: '022', mono: true, oninput: debounce(() => um(), 100), label: 'umask' });
      umask.classList.add('narrow');
      const umOut = h('div');
      let state = DV.chmodFromOctal('755');
      const specials = [['setuid', 'Set UID'], ['setgid', 'Set GID'], ['sticky', 'Sticky']].map(([k, l]) => { const c = checkbox(l, { onchange: () => { state.special[k] = c.input.checked; sync('grid'); } }); c.dataset.k = k; return c; });
      function draw() {
        grid.replaceChildren(h('thead', h('tr', h('th', ''), h('th', 'Read'), h('th', 'Write'), h('th', 'Execute'))), h('tbody', state.perms.map((p, i) => h('tr', h('th', p.who[0].toUpperCase() + p.who.slice(1)), ['read', 'write', 'execute'].map((k) => {
          const c = h('input', { type: 'checkbox', checked: p[k], 'aria-label': `${p.who} ${k}`, onchange: () => { state.perms[i][k] = c.checked; sync('grid'); } });
          return h('td', c);
        })))));
        specials.forEach((s) => { s.input.checked = state.special[s.dataset.k]; });
      }
      function sync(src) {
        const o = DV.chmodToOctal(state);
        const s = DV.chmodSymbolic(state);
        if (src !== 'octal') octal.value = o;
        if (src !== 'sym') symbolic.value = s;
        if (src !== 'grid') draw();
        const who = state.perms.map((p, i) => `${['u', 'g', 'o'][i]}=${p.read ? 'r' : ''}${p.write ? 'w' : ''}${p.execute ? 'x' : ''}`).join(',');
        cmd.replaceChildren(copyChips([`chmod ${o} file`, `chmod ${who} file`, `-${s}`]));
        err.clear();
      }
      function fromOctal() { try { state = DV.chmodFromOctal(octal.value); sync('octal'); } catch (e) { err.show(e.message); } }
      function fromSym() { try { state = DV.chmodFromSymbolic(symbolic.value); sync('sym'); } catch (e) { err.show(e.message); } }
      function um() { try { const r = DV.umaskResult(umask.value); umOut.replaceChildren(kvTable([['New files', `${r.files} (${DV.chmodSymbolic(DV.chmodFromOctal(r.files))})`], ['New directories', `${r.directories} (${DV.chmodSymbolic(DV.chmodFromOctal(r.directories))})`]], { copyable: false })); } catch (e) { umOut.replaceChildren(notice(e.message, 'warn')); } }
      const presets = ['644', '755', '600', '700', '775', '664', '444', '1777', '4755'];
      root.append(h('div.row', field('Octal', octal), field('Symbolic', symbolic)), h('div.chips', presets.map((p) => h('button.chip.mono', { type: 'button', onclick: () => { octal.value = p; fromOctal(); } }, p))), grid, options(...specials), err, cmd, h('h3', 'umask'), field('umask', umask), umOut);
      fromOctal();
      um();
    },
  },
  {
    id: 'user-agent-inspector', name: 'User-Agent Inspector', category: 'Browser', tags: [], description: 'Parse browser, engine, OS and device from a UA string', keywords: 'user agent parser ua browser os device bot',
    render(root, ctx) {
      const out = h('div');
      const pane = inputPane({ label: 'User-Agent', value: ctx.input ?? navigator.userAgent, rows: 3, oninput: debounce(run, 100), allowFile: false });
      function run() {
        const u = DV.parseUserAgent(pane.get());
        out.replaceChildren(kvTable([['Browser', `${u.browser} ${u.browserVersion}`.trim()], ['Engine', `${u.engine} ${u.engineVersion}`.trim()], ['Operating system', `${u.os} ${u.osVersion}`.trim()], ['Device type', u.device], ['Vendor', u.vendor], ['Model', u.model], ['Bot or tool', u.bot ? 'Yes' : 'No']], { copyable: false }));
      }
      const samples = [['This browser', navigator.userAgent], ['iPhone Safari', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'], ['Android Chrome', 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'], ['Firefox Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0'], ['Googlebot', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)']];
      root.append(pane, h('div.chips', samples.map(([l, s]) => h('button.chip', { type: 'button', onclick: () => pane.set(s) }, l))), out);
      run();
    },
  },
  {
    id: 'browser-info', name: 'Browser Info', category: 'Browser', tags: [], description: 'Screen, features and capabilities of this browser', keywords: 'browser info screen features capabilities webgl webgpu',
    render(root) {
      const out = h('div');
      async function run() {
        const n = navigator;
        let gpu = '';
        try {
          const gl = document.createElement('canvas').getContext('webgl');
          const ext = gl?.getExtension('WEBGL_debug_renderer_info');
          gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl ? gl.getParameter(gl.RENDERER) : 'Not available';
        } catch { gpu = 'Not available'; }
        let storage = '';
        try { const e = await n.storage.estimate(); storage = `${(e.usage / 1048576).toFixed(1)} MB used of ${(e.quota / 1073741824).toFixed(1)} GB`; } catch { /* ignore */ }
        const uaData = n.userAgentData ? `${n.userAgentData.brands.map((b) => `${b.brand} ${b.version}`).join(', ')} · ${n.userAgentData.platform}${n.userAgentData.mobile ? ' · mobile' : ''}` : '';
        const yes = (b) => (b ? '✓ Yes' : '✗ No');
        out.replaceChildren(
          h('h3', 'Browser'), kvTable([['User agent', n.userAgent], ['Client hints', uaData], ['Language', n.languages?.join(', ') ?? n.language], ['Time zone', Intl.DateTimeFormat().resolvedOptions().timeZone], ['Online', yes(n.onLine)], ['Cookies enabled', yes(n.cookieEnabled)], ['Do Not Track', n.doNotTrack ?? 'unspecified'], ['Logical CPU cores', n.hardwareConcurrency], ['Device memory (approx.)', n.deviceMemory ? `${n.deviceMemory} GB` : ''], ['Storage', storage], ['GPU', gpu]]),
          h('h3', 'Screen & window'), kvTable([['Screen', `${screen.width} × ${screen.height}`], ['Available', `${screen.availWidth} × ${screen.availHeight}`], ['Window (this view)', `${innerWidth} × ${innerHeight}`], ['Device pixel ratio', devicePixelRatio], ['Color depth', `${screen.colorDepth}-bit`], ['Orientation', screen.orientation?.type ?? ''], ['Prefers dark mode', yes(matchMedia('(prefers-color-scheme: dark)').matches)], ['Prefers reduced motion', yes(matchMedia('(prefers-reduced-motion: reduce)').matches)], ['Touch points', n.maxTouchPoints]], { copyable: false }),
          h('h3', 'Features'), kvTable([['WebGPU', yes('gpu' in n)], ['WebGL 2', yes(!!document.createElement('canvas').getContext('webgl2'))], ['WebAssembly', yes(typeof WebAssembly === 'object')], ['Service workers', yes('serviceWorker' in n)], ['Web Workers', yes(typeof Worker !== 'undefined')], ['IndexedDB', yes('indexedDB' in globalThis)], ['Clipboard API', yes(!!n.clipboard)], ['EyeDropper', yes('EyeDropper' in globalThis)], ['Web Share', yes('share' in n)], ['Bluetooth', yes('bluetooth' in n)], ['USB', yes('usb' in n)], ['File System Access', yes('showOpenFilePicker' in globalThis)], ['Speech recognition', yes('webkitSpeechRecognition' in globalThis || 'SpeechRecognition' in globalThis)], ['Notifications', yes('Notification' in globalThis)], ['WebRTC', yes('RTCPeerConnection' in globalThis)], ['Compression Streams', yes('CompressionStream' in globalThis)]], { copyable: false }),
        );
      }
      root.append(options(button('Refresh', run, { kind: 'ghost', iconName: 'refresh' }), button('Copy as JSON', () => copyText(JSON.stringify(Object.fromEntries([...out.querySelectorAll('tr')].map((r) => [r.cells[0]?.textContent, r.cells[1]?.textContent])), null, 2)), { kind: 'ghost', iconName: 'copy' })), out);
      run();
    },
  },
  {
    id: 'keyboard-inspector', name: 'Keyboard Inspector', category: 'Browser', tags: [], description: 'See key, code and modifiers for any keypress, plus app shortcuts', keywords: 'keyboard keycode key code event modifiers shortcuts',
    render(root) {
      const big = h('div.key-big', 'Press any key');
      const info = h('div');
      const history = h('div.chips');
      const pad = h('div.key-pad', { tabindex: 0, role: 'application', 'aria-label': 'Keyboard capture area. Click here and press keys.' }, big);
      pad.addEventListener('keydown', (e) => {
        if (!(e.key === 'Tab' && e.shiftKey)) e.preventDefault();
        const combo = [e.ctrlKey && 'Ctrl', e.metaKey && (navigator.platform.includes('Mac') ? '⌘' : 'Meta'), e.altKey && (navigator.platform.includes('Mac') ? '⌥' : 'Alt'), e.shiftKey && 'Shift', !['Control', 'Meta', 'Alt', 'Shift'].includes(e.key) && (e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key)].filter(Boolean).join(' + ');
        big.textContent = combo || e.key;
        info.replaceChildren(kvTable([['event.key', JSON.stringify(e.key)], ['event.code', e.code], ['event.keyCode (deprecated)', e.keyCode], ['event.which (deprecated)', e.which], ['event.location', ['Standard', 'Left', 'Right', 'Numpad'][e.location] ?? e.location], ['Modifiers', [e.ctrlKey && 'ctrlKey', e.shiftKey && 'shiftKey', e.altKey && 'altKey', e.metaKey && 'metaKey'].filter(Boolean).join(', ') || 'none'], ['Repeat', e.repeat ? 'yes' : 'no'], ['Composing (IME)', e.isComposing ? 'yes' : 'no'], ['JS check', `e.key === ${JSON.stringify(e.key)}`]]));
        history.prepend(h('span.chip.mono', combo || e.code));
        while (history.children.length > 12) history.lastChild.remove();
      });
      const shortcuts = [['VS Code', 'Command palette', 'Ctrl/⌘ + Shift + P'], ['VS Code', 'Quick open file', 'Ctrl/⌘ + P'], ['VS Code', 'Multi-cursor next match', 'Ctrl/⌘ + D'], ['VS Code', 'Toggle terminal', 'Ctrl + `'], ['Chrome', 'DevTools', 'F12 or Ctrl/⌘ + Shift + I'], ['Chrome', 'Reopen closed tab', 'Ctrl/⌘ + Shift + T'], ['Chrome', 'Hard reload', 'Ctrl/⌘ + Shift + R'], ['Chrome', 'Open this side panel', 'Ctrl/⌘ + Shift + Y (DevKit)'], ['macOS', 'Screenshot area', '⌘ + Shift + 4'], ['Windows', 'Screenshot area', 'Win + Shift + S'], ['Terminal', 'Clear screen', 'Ctrl + L'], ['Terminal', 'Search history', 'Ctrl + R'], ['Slack', 'Jump to conversation', 'Ctrl/⌘ + K'], ['GitHub', 'Command palette', 'Ctrl/⌘ + K'], ['GitHub', 'Open in web editor', '.']];
      root.append(notice('Click the box, then press keys. Browser-reserved shortcuts may not reach the page.'), pad, info, history, h('details', h('summary', 'Common app shortcuts'), dataTable(['App', 'Action', 'Shortcut'], shortcuts.map(([a, b, c]) => ({ App: a, Action: b, Shortcut: c })), { mono: false })));
      setTimeout(() => pad.focus(), 50);
    },
  },
];
