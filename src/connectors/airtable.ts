import Airtable from 'airtable';
import { CONFIG } from '../config/index.js';

const TABLE_JOURNAL = 'Journal';
const TABLE_CARNET  = 'Carnet adresse';

let base: any = null;
if (CONFIG.airtableApiKey && CONFIG.airtableBaseId) {
  base = new Airtable({ apiKey: CONFIG.airtableApiKey }).base(CONFIG.airtableBaseId);
}

export type JournalStatus =
  | '0 A faire'
  | '1 Suivi'
  | '3 Fait'
  | 'PRIORITAIRE'
  | 'Top 1';

export type JournalCategorie =
  | 'Maintenant'
  | 'Prochaines commandes'
  | 'Administratif'
  | 'application'
  | 'Evenement'
  | 'Agents'
  | 'Commandes'
  | 'Materiel'
  | 'ST'
  | 'Véhicule'
  | 'Portage'
  | 'Recettes';

function journalUrl(recordId: string) {
  return `https://airtable.com/${CONFIG.airtableBaseId}/tblfy6k0xI5YlpgVe/${recordId}`;
}

// ==================== TÂCHES ====================

/**
 * Crée une tâche dans la table Journal.
 */
export async function createJournalTask(params: {
  titre: string;
  status?: JournalStatus;
  categorie?: JournalCategorie;
  deadline?: string;
  contenu?: string;
  contactIds?: string[];
  perso?: boolean;
}) {
  if (!base) throw new Error('Airtable non configuré');

  const fields: any = {
    'titre':  params.titre,
    'Status': params.status || '0 A faire'
  };

  if (params.categorie)       fields['Categorie'] = params.categorie;
  if (params.deadline)        fields['dead line']  = params.deadline;
  if (params.contenu)         fields['Contenu']    = params.contenu;
  if (params.perso)           fields['Perso']      = true;
  if (params.contactIds?.length)
    fields['Qui'] = params.contactIds.map(id => ({ id }));

  try {
    const records = await base(TABLE_JOURNAL).create([{ fields }]);
    return {
      id:    records[0].id,
      titre: params.titre,
      url:   journalUrl(records[0].id)
    };
  } catch (err: any) {
    throw new Error(`Airtable createTask: ${err.message}`);
  }
}

/**
 * Lit les tâches depuis Journal.
 */
export async function getJournalTasks(params: {
  filter: 'pending' | 'overdue' | 'today' | 'categorie' | 'all';
  categorie?: string;
  limit?: number;
}) {
  if (!base) return [];

  const conditions: string[] = ["NOT({Status} = '3 Fait')"];

  if (params.filter === 'overdue') {
    conditions.push("IS_BEFORE({dead line}, TODAY())");
    conditions.push("{dead line} != ''");
  }
  if (params.filter === 'today') {
    conditions.push("IS_SAME({dead line}, TODAY(), 'day')");
  }
  if (params.filter === 'categorie' && params.categorie) {
    conditions.push(`{Categorie} = "${params.categorie}"`);
  }

  const formula = conditions.length === 1
    ? conditions[0]
    : `AND(${conditions.join(', ')})`;

  try {
    const records = await base(TABLE_JOURNAL).select({
      filterByFormula: formula,
      maxRecords: params.limit || 15,
      sort: [{ field: 'dead line', direction: 'asc' }],
      fields: ['titre', 'Status', 'Categorie', 'dead line', 'Echeance', 'Contenu']
    }).firstPage();

    return records.map((r: any) => ({
      id:        r.id,
      titre:     r.fields['titre']     as string,
      status:    r.fields['Status']    as string,
      categorie: r.fields['Categorie'] as string  || null,
      deadline:  r.fields['dead line'] as string  || null,
      echeance:  r.fields['Echeance']  as number  || null,
      contenu:   r.fields['Contenu']   as string  || null
    }));
  } catch (err: any) {
    console.error('[Airtable] getJournalTasks error:', err.message);
    return [];
  }
}

/**
 * Recherche une tâche par titre (match partiel, insensible à la casse).
 */
export async function findTaskByTitle(titleSearch: string) {
  if (!base) return [];

  const safe    = titleSearch.toLowerCase().replace(/"/g, '');
  const formula = `AND(NOT({Status} = '3 Fait'), FIND(LOWER("${safe}"), LOWER({titre})) > 0)`;

  try {
    const records = await base(TABLE_JOURNAL).select({
      filterByFormula: formula,
      maxRecords: 5,
      fields: ['titre', 'Status', 'Categorie', 'dead line']
    }).firstPage();

    return records.map((r: any) => ({
      id:        r.id,
      titre:     r.fields['titre']     as string,
      status:    r.fields['Status']    as string,
      categorie: r.fields['Categorie'] as string || null,
      deadline:  r.fields['dead line'] as string || null
    }));
  } catch (err: any) {
    console.error('[Airtable] findTaskByTitle error:', err.message);
    return [];
  }
}

/**
 * Met à jour un enregistrement Journal.
 */
export async function updateJournalRecord(
  recordId: string,
  updates: {
    status?:    JournalStatus;
    categorie?: JournalCategorie;
    deadline?:  string;
    contenu?:   string;
    realise?:   boolean;
  }
) {
  if (!base) throw new Error('Airtable non configuré');

  const fields: any = {};
  if (updates.status)              fields['Status']    = updates.status;
  if (updates.categorie)           fields['Categorie'] = updates.categorie;
  if (updates.deadline)            fields['dead line'] = updates.deadline;
  if (updates.contenu)             fields['Contenu']   = updates.contenu;
  if (updates.realise !== undefined) fields['réalisé'] = updates.realise;

  const record = await base(TABLE_JOURNAL).update(recordId, fields);
  return {
    id:    record.id,
    titre: record.fields['titre'] as string,
    status: record.fields['Status'] as string
  };
}

// ==================== MAIL (2 étapes) ====================

/**
 * Étape 1 — Crée un brouillon de mail dans Journal SANS déclencher l'envoi.
 * (Envoi non défini → l'automation Airtable ne se déclenche pas)
 * L'utilisateur doit valider via Telegram.
 */
export async function createMailDraft(params: {
  sujet:      string;
  contenu:    string;
  contactId?: string;
}) {
  if (!base) throw new Error('Airtable non configuré');

  const fields: any = {
    'titre':  params.sujet,
    'Contenu': params.contenu,
    'Status': '0 A faire'
  };

  if (params.contactId) fields['Qui'] = [{ id: params.contactId }];

  const records = await base(TABLE_JOURNAL).create([{ fields }]);
  return {
    id:      records[0].id,
    sujet:   params.sujet,
    contenu: params.contenu,
    url:     journalUrl(records[0].id)
  };
}

/**
 * Étape 2 — Déclenche l'envoi en mettant Envoi="Mail".
 * Appelé après validation de l'utilisateur via bouton Telegram.
 */
export async function triggerMailSend(recordId: string) {
  if (!base) throw new Error('Airtable non configuré');
  await base(TABLE_JOURNAL).update(recordId, { 'Envoi': 'Mail' });
  return { success: true, id: recordId };
}

/**
 * Supprime un brouillon annulé.
 */
export async function deleteRecord(recordId: string) {
  if (!base) return;
  try {
    await base(TABLE_JOURNAL).destroy(recordId);
  } catch (err: any) {
    console.warn('[Airtable] deleteRecord error:', err.message);
  }
}

// ==================== RDV (2 étapes) ====================

/**
 * Étape 1 — Crée un enregistrement RDV sans déclencher l'automation.
 * (Envoi non défini → pas de création Outlook)
 */
export async function createRdvDraft(params: {
  titre:       string;
  rdvStart:    string;
  rdvEnd:      string;
  contenu?:    string;
  contactIds?: string[];
}) {
  if (!base) throw new Error('Airtable non configuré');

  const fields: any = {
    'titre':   params.titre,
    'Status':  '0 A faire',
    'RDV':     params.rdvStart,
    'RDV Fin': params.rdvEnd
  };

  if (params.contenu)          fields['Contenu'] = params.contenu;
  if (params.contactIds?.length)
    fields['Qui'] = params.contactIds.map(id => ({ id }));

  const records = await base(TABLE_JOURNAL).create([{ fields }]);
  return {
    id:       records[0].id,
    titre:    params.titre,
    rdvStart: params.rdvStart,
    rdvEnd:   params.rdvEnd,
    url:      journalUrl(records[0].id)
  };
}

/**
 * Étape 2 — Déclenche la création Outlook en mettant Envoi="Rdv".
 * Double effet : enregistrement Airtable existant + événement Outlook créé.
 * Appelé après validation de l'utilisateur via bouton Telegram.
 */
export async function triggerRdvCreate(recordId: string) {
  if (!base) throw new Error('Airtable non configuré');
  await base(TABLE_JOURNAL).update(recordId, { 'Envoi': 'Rdv' });
  return { success: true, id: recordId };
}

// ==================== CONTACTS ====================

/**
 * Recherche un contact dans le Carnet d'adresses par nom.
 */
export async function searchContact(name: string): Promise<Array<{
  id:        string;
  nom:       string;
  mail:      string | null;
  telephone: string | null;
}>> {
  if (!base) return [];

  const safe    = name.toLowerCase().replace(/"/g, '');
  const formula = `FIND(LOWER("${safe}"), LOWER({Nom})) > 0`;

  try {
    const records = await base(TABLE_CARNET).select({
      filterByFormula: formula,
      maxRecords: 5,
      fields: ['Nom', 'Mail', 'Telephone']
    }).firstPage();

    return records.map((r: any) => ({
      id:        r.id,
      nom:       r.fields['Nom']       as string || '',
      mail:      r.fields['Mail']      as string || null,
      telephone: r.fields['Telephone'] as string || null
    }));
  } catch (err: any) {
    console.error('[Airtable] searchContact error:', err.message);
    return [];
  }
}
