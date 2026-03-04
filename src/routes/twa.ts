/**
 * Routes TWA (Telegram Web App).
 *
 * GET  /twa/draft?token=xxx        → page HTML de l'éditeur de brouillon mail
 * POST /twa/draft                  → { token, sujet, contenu } → sauvegarde les modifs
 * GET  /twa/tasks?token=xxx        → page HTML de la todo list
 * POST /twa/tasks/toggle           → { token, taskId } → toggle statut Notion
 */

import { Router } from 'express';
import { getTwaToken, updateTwaTokenDraft } from '../db/twa-tokens.js';
import { getTaskToken } from '../db/twa-task-tokens.js';
import { getTodoById, updateTodo } from '../connectors/notion.js';
import type { NotionTodo } from '../connectors/notion.js';

export const twaRouter = Router();

// ── GET /twa/draft ────────────────────────────────────────────────────────────

twaRouter.get('/draft', (req, res) => {
  const token = req.query.token as string | undefined;

  if (!token) {
    return res.status(400).send(errorPage('Lien invalide', 'Paramètre token manquant.'));
  }

  const draft = getTwaToken(token);

  if (!draft) {
    return res.status(410).send(errorPage(
      'Lien expiré',
      'Ce lien est expiré ou déjà utilisé.\nRetourne dans Telegram et demande un nouveau brouillon.'
    ));
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(editorPage(token, draft.sujet, draft.contenu, draft.destinataire));
});

// ── POST /twa/draft ───────────────────────────────────────────────────────────

twaRouter.post('/draft', (req, res) => {
  const { token, sujet, contenu } = req.body as {
    token?: string;
    sujet?: string;
    contenu?: string;
  };

  if (!token || !sujet || !contenu) {
    return res.status(400).json({ success: false, error: 'Champs token, sujet et contenu requis' });
  }

  const draft = getTwaToken(token);
  if (!draft) {
    return res.status(410).json({ success: false, error: 'Token expiré ou introuvable' });
  }

  updateTwaTokenDraft(token, sujet.trim(), contenu.trim());

  res.json({ success: true, message: 'Brouillon mis à jour. Tu peux maintenant cliquer "Envoyer" dans Telegram.' });
});

// ── GET /twa/tasks ────────────────────────────────────────────────────────────

twaRouter.get('/tasks', async (req, res) => {
  const token = req.query.token as string | undefined;

  if (!token) {
    return res.status(400).send(errorPage('Lien invalide', 'Paramètre token manquant.'));
  }

  const session = getTaskToken(token);
  if (!session) {
    return res.status(410).send(errorPage(
      'Lien expiré',
      'Ce lien a expiré (8h).\nLe prochain briefing générera un nouveau lien.'
    ));
  }

  // Charger les tâches en temps réel depuis Notion
  const tasks = (await Promise.all(session.taskIds.map(id => getTodoById(id))))
    .filter((t): t is NotionTodo => t !== null);

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(tasksPage(token, tasks));
});

// ── POST /twa/tasks/toggle ────────────────────────────────────────────────────

twaRouter.post('/tasks/toggle', async (req, res) => {
  const { token, taskId } = req.body as { token?: string; taskId?: string };

  if (!token || !taskId) {
    return res.status(400).json({ success: false, error: 'Champs token et taskId requis' });
  }

  const session = getTaskToken(token);
  if (!session) {
    return res.status(410).json({ success: false, error: 'Token expiré ou introuvable' });
  }

  if (!session.taskIds.includes(taskId)) {
    return res.status(403).json({ success: false, error: 'Tâche non autorisée pour ce token' });
  }

  const current = await getTodoById(taskId);
  if (!current) {
    return res.status(404).json({ success: false, error: 'Tâche introuvable dans Notion' });
  }

  const wasDone = current.statut === 'Archivé';
  const newStatus = wasDone ? 'À faire' : 'Archivé';
  await updateTodo(taskId, { statut: newStatus });

  // Recharger toutes les tâches pour retourner l'état à jour
  const tasks = (await Promise.all(session.taskIds.map(id => getTodoById(id))))
    .filter((t): t is NotionTodo => t !== null);

  res.json({ success: true, tasks });
});

// ── Templates HTML ────────────────────────────────────────────────────────────

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function editorPage(token: string, sujet: string, contenu: string, destinataire?: string): string {
  const destLine = destinataire
    ? `<div class="dest">À : <strong>${escapeHtml(destinataire)}</strong></div>`
    : '';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Brouillon mail</title>
  <script src="https://telegram.org/js/telegram-web-app.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: var(--tg-theme-bg-color, #fff);
      color: var(--tg-theme-text-color, #222);
      padding: 16px;
      max-width: 600px;
      margin: 0 auto;
    }
    h1 { font-size: 18px; margin-bottom: 12px; }
    .dest {
      font-size: 14px;
      color: var(--tg-theme-hint-color, #888);
      margin-bottom: 12px;
    }
    label {
      display: block;
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 4px;
      color: var(--tg-theme-hint-color, #666);
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    input, textarea {
      width: 100%;
      border: 1px solid var(--tg-theme-hint-color, #ccc);
      border-radius: 8px;
      padding: 10px 12px;
      font-size: 15px;
      background: var(--tg-theme-secondary-bg-color, #f5f5f5);
      color: var(--tg-theme-text-color, #222);
      margin-bottom: 16px;
      outline: none;
    }
    input:focus, textarea:focus {
      border-color: var(--tg-theme-button-color, #2481cc);
    }
    textarea {
      min-height: 200px;
      resize: vertical;
      line-height: 1.5;
    }
    button {
      width: 100%;
      padding: 14px;
      background: var(--tg-theme-button-color, #2481cc);
      color: var(--tg-theme-button-text-color, #fff);
      border: none;
      border-radius: 10px;
      font-size: 16px;
      font-weight: 600;
      cursor: pointer;
      margin-bottom: 10px;
    }
    button:active { opacity: 0.85; }
    button.secondary {
      background: var(--tg-theme-secondary-bg-color, #f0f0f0);
      color: var(--tg-theme-text-color, #333);
    }
    .status {
      text-align: center;
      font-size: 14px;
      color: var(--tg-theme-hint-color, #888);
      min-height: 20px;
      margin-bottom: 8px;
    }
    .status.ok  { color: #27ae60; }
    .status.err { color: #e74c3c; }
  </style>
</head>
<body>
  <h1>✏️ Modifier le brouillon</h1>
  ${destLine}

  <label for="sujet">Objet</label>
  <input id="sujet" type="text" value="${escapeHtml(sujet)}" placeholder="Objet du mail">

  <label for="contenu">Corps du mail</label>
  <textarea id="contenu" placeholder="Contenu...">${escapeHtml(contenu)}</textarea>

  <div id="status" class="status"></div>

  <button id="saveBtn" onclick="saveDraft()">💾 Sauvegarder les modifications</button>
  <button class="secondary" onclick="closeApp()">← Retour à Telegram</button>

  <script>
    const tg = window.Telegram?.WebApp;
    if (tg) {
      tg.ready();
      tg.expand();
    }

    async function saveDraft() {
      const btn = document.getElementById('saveBtn');
      const status = document.getElementById('status');
      const sujet = document.getElementById('sujet').value.trim();
      const contenu = document.getElementById('contenu').value.trim();

      if (!sujet || !contenu) {
        status.textContent = '⚠️ Objet et corps sont requis.';
        status.className = 'status err';
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Sauvegarde...';
      status.textContent = '';
      status.className = 'status';

      try {
        const resp = await fetch('/dispatcher/twa/draft', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: '${escapeHtml(token)}', sujet, contenu })
        });
        const data = await resp.json();

        if (data.success) {
          status.textContent = '✅ Sauvegardé ! Confirme l\\'envoi dans Telegram.';
          status.className = 'status ok';
          btn.textContent = '✅ Sauvegardé';
          if (tg) setTimeout(() => tg.close(), 1500);
        } else {
          throw new Error(data.error || 'Erreur inconnue');
        }
      } catch (err) {
        status.textContent = '❌ Erreur : ' + err.message;
        status.className = 'status err';
        btn.disabled = false;
        btn.textContent = '💾 Sauvegarder les modifications';
      }
    }

    function closeApp() {
      if (tg) tg.close();
    }
  </script>
</body>
</html>`;
}

function errorPage(title: string, message: string): string {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <script src="https://telegram.org/js/telegram-web-app.js"></script>
  <style>
    body {
      font-family: -apple-system, sans-serif;
      display: flex; flex-direction: column;
      align-items: center; justify-content: center;
      min-height: 100vh; padding: 20px;
      text-align: center;
      background: var(--tg-theme-bg-color, #fff);
      color: var(--tg-theme-text-color, #333);
    }
    h1 { font-size: 20px; margin-bottom: 12px; }
    p  { font-size: 15px; white-space: pre-line; color: var(--tg-theme-hint-color, #666); }
  </style>
</head>
<body>
  <h1>⚠️ ${escapeHtml(title)}</h1>
  <p>${escapeHtml(message)}</p>
  <script>
    const tg = window.Telegram?.WebApp;
    if (tg) { tg.ready(); tg.expand(); }
  </script>
</body>
</html>`;
}

function tasksPage(token: string, tasks: NotionTodo[]): string {
  const today = new Date().toISOString().split('T')[0];

  const taskRows = tasks.map(t => {
    const done = t.statut === 'Archivé';
    const overdue = t.echeance && t.echeance < today && !done;
    const isPrioritaire = t.statut === 'Prioritaire' || t.statut === 'Top 1';

    const echeanceStr = t.echeance
      ? ` <span class="due${overdue ? ' overdue' : ''}">${escapeHtml(t.echeance)}</span>`
      : '';
    const catStr = t.categorie
      ? ` <span class="cat">${escapeHtml(t.categorie)}</span>`
      : '';
    const meta = (t.echeance || t.categorie) ? `<div class="meta">${echeanceStr}${catStr}</div>` : '';

    return `<li class="task-item${done ? ' done' : ''}${isPrioritaire ? ' prioritaire' : ''}${overdue ? ' overdue' : ''}" data-id="${escapeHtml(t.id)}">
  <label>
    <input type="checkbox" ${done ? 'checked' : ''} onchange="toggle('${escapeHtml(t.id)}', this)">
    <span class="title">${escapeHtml(t.titre)}</span>
  </label>
  ${meta}
</li>`;
  }).join('\n');

  const pending = tasks.filter(t => t.statut !== 'Archivé').length;
  const doneCnt = tasks.filter(t => t.statut === 'Archivé').length;
  const subtitle = `${pending} à faire${doneCnt > 0 ? `, ${doneCnt} faite${doneCnt > 1 ? 's' : ''}` : ''}`;

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tâches du matin</title>
  <script src="https://telegram.org/js/telegram-web-app.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: var(--tg-theme-bg-color, #f5f5f5);
      color: var(--tg-theme-text-color, #222);
      padding: 16px;
      max-width: 600px;
      margin: 0 auto;
    }
    h1 { font-size: 18px; margin-bottom: 4px; }
    .subtitle {
      font-size: 13px;
      color: var(--tg-theme-hint-color, #888);
      margin-bottom: 16px;
    }
    ul { list-style: none; }
    .task-item {
      background: var(--tg-theme-secondary-bg-color, #fff);
      border-radius: 10px;
      padding: 12px 14px;
      margin-bottom: 8px;
      transition: opacity 0.2s;
    }
    .task-item.done { opacity: 0.45; }
    .task-item.prioritaire { border-left: 3px solid #e67e22; }
    .task-item.overdue { border-left: 3px solid #e74c3c; }
    label {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      cursor: pointer;
    }
    input[type="checkbox"] {
      margin-top: 2px;
      width: 18px;
      height: 18px;
      flex-shrink: 0;
      accent-color: var(--tg-theme-button-color, #2481cc);
    }
    .title {
      font-size: 15px;
      line-height: 1.4;
    }
    .task-item.done .title { text-decoration: line-through; }
    .meta {
      margin-top: 4px;
      padding-left: 28px;
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .due {
      font-size: 12px;
      color: var(--tg-theme-hint-color, #888);
    }
    .due.overdue { color: #e74c3c; font-weight: 600; }
    .cat {
      font-size: 12px;
      color: var(--tg-theme-hint-color, #888);
      background: var(--tg-theme-bg-color, #eee);
      border-radius: 4px;
      padding: 1px 5px;
    }
    .empty {
      text-align: center;
      padding: 40px 20px;
      color: var(--tg-theme-hint-color, #888);
      font-size: 15px;
    }
    .spinner {
      display: none;
      position: fixed;
      top: 8px;
      right: 12px;
      font-size: 18px;
      animation: spin 1s linear infinite;
    }
    .spinner.active { display: block; }
    @keyframes spin { to { transform: rotate(360deg); } }
  </style>
</head>
<body>
  <div class="spinner" id="spinner">⏳</div>
  <h1>📋 Tâches du matin</h1>
  <div class="subtitle" id="subtitle">${escapeHtml(subtitle)}</div>

  ${tasks.length === 0
    ? '<div class="empty">🎉 Aucune tâche — tout est à jour !</div>'
    : `<ul id="taskList">${taskRows}</ul>`}

  <script>
    const tg = window.Telegram?.WebApp;
    if (tg) { tg.ready(); tg.expand(); }

    const TOKEN = '${escapeHtml(token)}';

    async function toggle(taskId, checkbox) {
      const spinner = document.getElementById('spinner');
      spinner.classList.add('active');
      checkbox.disabled = true;

      try {
        const resp = await fetch('/dispatcher/twa/tasks/toggle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: TOKEN, taskId })
        });
        const data = await resp.json();

        if (data.success && data.tasks) {
          renderTasks(data.tasks);
        } else {
          checkbox.checked = !checkbox.checked;
          alert('Erreur : ' + (data.error || 'Inconnue'));
        }
      } catch (err) {
        checkbox.checked = !checkbox.checked;
        alert('Erreur réseau : ' + err.message);
      } finally {
        spinner.classList.remove('active');
        checkbox.disabled = false;
      }
    }

    function escHtml(str) {
      return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }

    function renderTasks(tasks) {
      const today = new Date().toISOString().split('T')[0];
      const list = document.getElementById('taskList');
      if (!list) return;

      list.innerHTML = tasks.map(t => {
        const done = t.statut === 'Archivé';
        const overdue = t.echeance && t.echeance < today && !done;
        const isPrio = t.statut === 'Prioritaire' || t.statut === 'Top 1';
        let cls = 'task-item';
        if (done) cls += ' done';
        if (isPrio) cls += ' prioritaire';
        if (overdue) cls += ' overdue';

        const dueMeta = t.echeance
          ? \`<span class="due\${overdue ? ' overdue' : ''}">\${escHtml(t.echeance)}</span>\`
          : '';
        const catMeta = t.categorie
          ? \`<span class="cat">\${escHtml(t.categorie)}</span>\`
          : '';
        const meta = (dueMeta || catMeta) ? \`<div class="meta">\${dueMeta}\${catMeta}</div>\` : '';

        return \`<li class="\${cls}" data-id="\${escHtml(t.id)}">
  <label>
    <input type="checkbox" \${done ? 'checked' : ''} onchange="toggle('\${escHtml(t.id)}', this)">
    <span class="title">\${escHtml(t.titre)}</span>
  </label>
  \${meta}
</li>\`;
      }).join('');

      const pending = tasks.filter(t => t.statut !== 'Archivé').length;
      const done = tasks.filter(t => t.statut === 'Archivé').length;
      document.getElementById('subtitle').textContent =
        pending + ' à faire' + (done > 0 ? ', ' + done + ' faite' + (done > 1 ? 's' : '') : '');
    }
  </script>
</body>
</html>`;
}
