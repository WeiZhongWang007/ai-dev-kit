function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderHtmlDashboard({ projectName, preset, generatedAt, tasks }) {
  const totalTasks = tasks.length;
  const doneCount = tasks.filter((t) => t.inferredStep === 'done').length;
  const activeCount = totalTasks - doneCount;
  const blockedCount = tasks.filter((t) => t.blockers.length > 0).length;
  const totalAcs = tasks.reduce((sum, t) => sum + (t.acSummary?.total || 0), 0);
  const passedAcs = tasks.reduce((sum, t) => sum + (t.acSummary?.pass || 0), 0);
  const acRate = totalAcs > 0 ? Math.round((passedAcs / totalAcs) * 100) : 0;

  const cardsHtml =
    tasks.length === 0
      ? `<div class="empty-state">No tasks found yet. Run <code>ai-dev-kit new &lt;task-id&gt; --title "..."</code> to create one.</div>`
      : tasks.map((t) => renderTaskCard(t)).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ai-dev-kit Dashboard — ${escapeHtml(projectName)}</title>
  <style>
    :root {
      --bg: #0f172a;
      --surface: #1e293b;
      --surface-2: #0b1220;
      --border: #334155;
      --text: #f8fafc;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --green: #34d399;
      --amber: #fbbf24;
      --red: #f87171;
      --purple: #a78bfa;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
      padding: 28px 20px 56px;
    }
    .container { max-width: 1120px; margin: 0 auto; }
    header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
      margin-bottom: 24px;
      padding-bottom: 16px;
      border-bottom: 1px solid var(--border);
    }
    h1 { margin: 0; font-size: 1.5rem; letter-spacing: -0.02em; }
    .meta { color: var(--muted); font-size: 0.875rem; }
    .kpis {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 12px;
      margin-bottom: 22px;
    }
    .kpi {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px 16px;
    }
    .kpi-label { font-size: 0.78rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
    .kpi-value { font-size: 1.65rem; font-weight: 700; margin-top: 4px; }
    .kpi-sub { font-size: 0.8rem; color: var(--muted); }
    .filters {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 18px;
    }
    .filter-btn {
      background: var(--surface);
      color: var(--muted);
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 6px 14px;
      font-size: 0.85rem;
      cursor: pointer;
    }
    .filter-btn.active {
      background: var(--accent);
      color: #082f49;
      border-color: var(--accent);
      font-weight: 600;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(480px, 1fr));
      gap: 16px;
    }
    @media (max-width: 600px) {
      .grid { grid-template-columns: 1fr; }
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 18px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .card.hidden { display: none; }
    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
    }
    .card-title { font-size: 1.05rem; font-weight: 600; margin: 0; }
    .card-id { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.8rem; color: var(--accent); }
    .badges { display: flex; gap: 6px; flex-wrap: wrap; }
    .badge {
      font-size: 0.72rem;
      font-weight: 600;
      padding: 3px 8px;
      border-radius: 999px;
      text-transform: uppercase;
      border: 1px solid var(--border);
    }
    .badge-small { background: rgba(56, 189, 248, 0.14); color: var(--accent); border-color: rgba(56, 189, 248, 0.35); }
    .badge-medium { background: rgba(167, 139, 250, 0.14); color: var(--purple); border-color: rgba(167, 139, 250, 0.35); }
    .badge-large { background: rgba(251, 191, 36, 0.14); color: var(--amber); border-color: rgba(251, 191, 36, 0.35); }
    .badge-step { background: var(--surface-2); color: var(--text); }
    .badge-done { background: rgba(52, 211, 153, 0.15); color: var(--green); border-color: rgba(52, 211, 153, 0.4); }
    .gates {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      font-size: 0.8rem;
    }
    .gate-pill {
      padding: 3px 9px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--surface-2);
    }
    .gate-pass { border-color: rgba(52, 211, 153, 0.5); color: var(--green); }
    .gate-reject { border-color: rgba(248, 113, 113, 0.6); color: var(--red); }
    .gate-pending { color: var(--muted); }
    .progress-wrap { display: flex; flex-direction: column; gap: 5px; }
    .progress-label { display: flex; justify-content: space-between; font-size: 0.82rem; color: var(--muted); }
    .bar { height: 8px; border-radius: 999px; background: var(--surface-2); overflow: hidden; display: flex; }
    .bar-pass { background: var(--green); }
    .bar-fail { background: var(--red); }
    .repos { display: flex; flex-wrap: wrap; gap: 6px; }
    .repo-chip {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.76rem;
      padding: 3px 8px;
      border-radius: 6px;
      background: var(--surface-2);
      border: 1px solid var(--border);
    }
    .repo-dirty { border-color: rgba(251, 191, 36, 0.55); color: var(--amber); }
    .repo-missing { border-color: rgba(248, 113, 113, 0.55); color: var(--red); }
    .blockers {
      background: rgba(248, 113, 113, 0.08);
      border: 1px solid rgba(248, 113, 113, 0.35);
      border-radius: 8px;
      padding: 8px 12px;
      font-size: 0.82rem;
    }
    .blockers ul { margin: 4px 0 0 18px; padding: 0; }
    .prompt-box {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 9px 11px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      font-size: 0.82rem;
    }
    .prompt-text { color: var(--muted); word-break: break-word; }
    .copy-btn {
      flex-shrink: 0;
      background: transparent;
      color: var(--accent);
      border: 1px solid rgba(56, 189, 248, 0.45);
      border-radius: 6px;
      padding: 4px 9px;
      font-size: 0.76rem;
      cursor: pointer;
    }
    .copy-btn:hover { background: rgba(56, 189, 248, 0.14); }
    .empty-state {
      background: var(--surface);
      border: 1px dashed var(--border);
      border-radius: 12px;
      padding: 36px;
      text-align: center;
      color: var(--muted);
    }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.85em;
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <h1>ai-dev-kit Dashboard</h1>
        <div class="meta">Project: <strong>${escapeHtml(projectName)}</strong> · Preset: <code>${escapeHtml(preset)}</code></div>
      </div>
      <div class="meta">Generated: ${escapeHtml(generatedAt)}</div>
    </header>

    <section class="kpis">
      <div class="kpi">
        <div class="kpi-label">Total Tasks</div>
        <div class="kpi-value">${totalTasks}</div>
        <div class="kpi-sub">${activeCount} active · ${doneCount} done</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">AC Pass Rate</div>
        <div class="kpi-value">${acRate}%</div>
        <div class="kpi-sub">${passedAcs} / ${totalAcs} passed</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Blocked Tasks</div>
        <div class="kpi-value" style="color:${blockedCount > 0 ? 'var(--amber)' : 'var(--green)'}">${blockedCount}</div>
        <div class="kpi-sub">${blockedCount > 0 ? 'Needs attention' : 'All clear'}</div>
      </div>
    </section>

    <div class="filters">
      <button class="filter-btn active" data-filter="all">All (${totalTasks})</button>
      <button class="filter-btn" data-filter="active">Active (${activeCount})</button>
      <button class="filter-btn" data-filter="blocked">Blocked (${blockedCount})</button>
      <button class="filter-btn" data-filter="done">Done (${doneCount})</button>
    </div>

    <main class="grid" id="task-grid">
      ${cardsHtml}
    </main>
  </div>

  <script>
    document.querySelectorAll('.filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const mode = btn.dataset.filter;
        document.querySelectorAll('.card').forEach((card) => {
          const isDone = card.dataset.done === 'true';
          const isBlocked = card.dataset.blocked === 'true';
          const show =
            mode === 'all' ||
            (mode === 'done' && isDone) ||
            (mode === 'active' && !isDone) ||
            (mode === 'blocked' && isBlocked);
          card.classList.toggle('hidden', !show);
        });
      });
    });

    document.querySelectorAll('.copy-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const text = btn.dataset.prompt || '';
        try {
          await navigator.clipboard.writeText(text);
          btn.textContent = 'Copied!';
          setTimeout(() => { btn.textContent = 'Copy Prompt'; }, 1500);
        } catch {
          btn.textContent = 'Select manually';
        }
      });
    });
  </script>
</body>
</html>
`;
}

function renderTaskCard(task) {
  const isDone = task.inferredStep === 'done';
  const isBlocked = task.blockers.length > 0;
  const totalAc = task.acSummary.total || 0;
  const passPct = totalAc > 0 ? Math.round((task.acSummary.pass / totalAc) * 100) : 0;
  const failPct = totalAc > 0 ? Math.round((task.acSummary.fail / totalAc) * 100) : 0;

  const gatesHtml = task.requiredGates
    .map((g) => {
      const cls = g.status === 'pass' ? 'gate-pass' : g.status === 'reject' ? 'gate-reject' : 'gate-pending';
      const icon = g.status === 'pass' ? '✓' : g.status === 'reject' ? '✗' : '○';
      return `<span class="gate-pill ${cls}">${icon} ${escapeHtml(g.gate)}</span>`;
    })
    .join('<span style="color:var(--muted)">→</span>');

  const reposHtml =
    Array.isArray(task.repoStatuses) && task.repoStatuses.length > 0
      ? `<div class="repos">${task.repoStatuses
          .map((r) => {
            if (!r.exists) {
              return `<span class="repo-chip repo-missing">${escapeHtml(r.name)} (missing)</span>`;
            }
            if (!r.isGitRepo) {
              return `<span class="repo-chip">${escapeHtml(r.name)} (no git)</span>`;
            }
            const dirtyCls = r.dirtyCount > 0 ? 'repo-dirty' : '';
            const dirtyTxt = r.dirtyCount > 0 ? ` · ${r.dirtyCount} dirty` : ' · clean';
            return `<span class="repo-chip ${dirtyCls}">${escapeHtml(r.name)}: ${escapeHtml(r.branch)}@${escapeHtml(r.commit)}${dirtyTxt}</span>`;
          })
          .join('')}</div>`
      : '';

  const blockersHtml = isBlocked
    ? `<div class="blockers"><strong>Blockers (${task.blockers.length})</strong><ul>${task.blockers
        .map((b) => `<li>${escapeHtml(b)}</li>`)
        .join('')}</ul></div>`
    : '';

  return `<article class="card" data-done="${isDone}" data-blocked="${isBlocked}">
    <div class="card-head">
      <div>
        <div class="card-id">${escapeHtml(task.id)}</div>
        <h2 class="card-title">${escapeHtml(task.title)}</h2>
      </div>
      <div class="badges">
        <span class="badge badge-${escapeHtml(task.tier)}">${escapeHtml(task.tier)}</span>
        <span class="badge ${isDone ? 'badge-done' : 'badge-step'}">${escapeHtml(task.inferredStep)}</span>
      </div>
    </div>
    <div class="meta">Owner: ${escapeHtml(task.owner)} · Target branch: <code>${escapeHtml(task.branch)}</code></div>
    <div class="gates">${gatesHtml}</div>
    <div class="progress-wrap">
      <div class="progress-label">
        <span>Acceptance Criteria</span>
        <span>${task.acSummary.pass}/${totalAc} pass${task.acSummary.fail ? ` · ${task.acSummary.fail} fail` : ''}${task.acSummary.pending ? ` · ${task.acSummary.pending} pending` : ''}</span>
      </div>
      <div class="bar">
        <div class="bar-pass" style="width:${passPct}%"></div>
        <div class="bar-fail" style="width:${failPct}%"></div>
      </div>
    </div>
    ${reposHtml}
    ${blockersHtml}
    <div class="prompt-box">
      <span class="prompt-text">${escapeHtml(task.nextPrompt)}</span>
      <button class="copy-btn" data-prompt="${escapeHtml(task.nextPrompt)}">Copy Prompt</button>
    </div>
  </article>`;
}
