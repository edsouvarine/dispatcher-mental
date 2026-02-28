/**
 * Routes TWA (Telegram Web App) — Éditeur de brouillons mail.
 *
 * GET  /twa/draft?token=xxx  → page HTML de l'éditeur
 * POST /twa/draft            → body { token, sujet, contenu } → sauvegarde les modifs
 */

import { Router } from 'express';
import { getTwaToken, updateTwaTokenDraft } from '../db/twa-tokens.js';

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
