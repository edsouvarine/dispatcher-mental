import Anthropic from '@anthropic-ai/sdk';
import { CONFIG } from '../config/index.js';

const anthropic = new Anthropic({ apiKey: CONFIG.anthropicApiKey });

async function downloadTelegramPhoto(fileId: string): Promise<{ data: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' }> {
  const token = CONFIG.telegramBotToken;

  const fileInfoResp = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${fileId}`);
  const fileInfo = await fileInfoResp.json() as { result?: { file_path: string }; ok: boolean };

  if (!fileInfo.ok || !fileInfo.result) {
    throw new Error(`Telegram getFile failed for file_id=${fileId}`);
  }

  const filePath = fileInfo.result.file_path;
  const imageResp = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);

  if (!imageResp.ok) {
    throw new Error(`Telegram file download failed: ${imageResp.status}`);
  }

  const buffer = await imageResp.arrayBuffer();
  const base64 = Buffer.from(buffer).toString('base64');

  const ext = filePath.split('.').pop()?.toLowerCase();
  const mimeType: 'image/jpeg' | 'image/png' | 'image/webp' =
    ext === 'png'  ? 'image/png'  :
    ext === 'webp' ? 'image/webp' :
    'image/jpeg';

  return { data: base64, mimeType };
}

/**
 * Transcrit le contenu d'une photo envoyée via Telegram.
 * Utilise Claude Vision (claude-sonnet-4-6) pour lire les notes manuscrites.
 * @param fileId  - Telegram file_id de la photo
 * @param caption - Texte de légende éventuel (aide le modèle à contextualiser)
 */
export async function transcribePhotoFromTelegram(fileId: string, caption?: string): Promise<string> {
  const { data, mimeType } = await downloadTelegramPhoto(fileId);

  const prompt = caption
    ? `Le message accompagnant cette photo est : "${caption}"\n\nTranscris fidèlement le texte manuscrit visible. Si la photo ne contient pas de texte, décris son contenu de façon concise. Réponds directement sans introduction ni commentaire.`
    : 'Transcris fidèlement le texte manuscrit visible dans cette image. S\'il n\'y a pas de texte, décris brièvement le contenu. Réponds directement sans introduction ni commentaire.';

  const response = await anthropic.messages.create({
    model: CONFIG.redactionModel,
    max_tokens: 1024,
    messages: [{
      role: 'user',
      content: [
        {
          type: 'image',
          source: { type: 'base64', media_type: mimeType, data },
        },
        { type: 'text', text: prompt },
      ],
    }],
  });

  const textBlock = response.content.find(b => b.type === 'text');
  return textBlock && textBlock.type === 'text' ? textBlock.text : 'Contenu illisible';
}
