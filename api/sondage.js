// Reçoit les réponses du sondage sistatribe.be/sondage.html
// et crée une ligne dans la base Notion « SISTA — Sondage prochains rendez-vous (site) ».
//
// Variables d'environnement Vercel :
//   NOTION_TOKEN        (obligatoire) clé de l'intégration Notion « SISTA site »
//   NOTION_SONDAGE_DB   (facultatif) ID de la base, sinon celui ci-dessous

const DEFAULT_DB = '436cc83da39b8137ba93f3a50b111e8f';

// Seules ces valeurs sont acceptées (elles doivent correspondre aux options Notion)
const OPTIONS = {
  'Déjà venue': ['Oui', 'Pas encore'],
  'Événement(s) suivi(s)': ['Paint & Wine (22/10)', 'Petit-déj magnets (24/11)'],
  'Ce qui a plu': ["L'activité", 'Les planches ou le petit-déj', 'La déco', 'Les rencontres', 'Le lieu'],
  'Repartie avec': ['Un contact pro', 'Une idée pour mon activité', 'Une nouvelle copine', 'Un vrai moment pour moi', 'Un peu déçue'],
  'Reviendrait': ['Oui sûr', 'Peut-être', 'Non'],
  'Formats': ['Petit-déj créatif (matin)', 'Lunch créatif (midi)', 'Afterwork apéro boissons (soir)', 'Afterwork apéro dînatoire (soir)', 'SISTA Day au coworking'],
  'Jours': ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'],
  'Activités': ['Peinture sur toile', 'Peinture sur bouteille ou verre', 'Aquarelle', 'Céramique', 'Mosaïque', 'Jaspage', 'Scrapbooking', 'Décorer son miroir', 'Magnets et petits objets déco',
    'Bougies parfumées', 'Cosmétiques maison', 'Perles et bijoux', 'Montage floral', 'Boxe féminine', 'Rando pique-nique', 'Autre'],
  'Fréquence': ['Chaque mois', 'Tous les 2 mois', 'De temps en temps'],
  'Budget': ["Jusqu'à 35 €", '35 à 50 €', '50 à 65 €', 'Plus de 65 € si ça vaut le coup'],
  'Échanges': ['Spontanés', 'Un peu guidés', 'Un mix'],
  'Source': ['Newsletter', 'Instagram', 'LinkedIn', 'Facebook', 'Direct'],
};
const SINGLE = ['Déjà venue', 'Reviendrait', 'Fréquence', 'Budget', 'Échanges', 'Source'];

const clean = (s, max = 2000) => String(s || '').replace(/\s+$/,'').slice(0, max);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  } catch (e) {
    return res.status(400).json({ error: 'Réponse illisible' });
  }

  // Piège à robots : ce champ est invisible pour les humains
  if (body.website) return res.status(200).json({ ok: true });

  const token = (process.env.NOTION_TOKEN || '').trim();
  if (!token) return res.status(500).json({ error: 'NOTION_TOKEN manquant' });
  const dbId = (process.env.NOTION_SONDAGE_DB || DEFAULT_DB).trim();

  const properties = {
    'Prénom': { title: [{ text: { content: clean(body.prenom, 100) || 'Anonyme' } }] },
  };

  for (const [prop, allowed] of Object.entries(OPTIONS)) {
    const raw = body[prop];
    if (SINGLE.includes(prop)) {
      if (typeof raw === 'string' && allowed.includes(raw)) properties[prop] = { select: { name: raw } };
    } else if (Array.isArray(raw)) {
      const vals = [...new Set(raw.filter(v => allowed.includes(v)))];
      if (vals.length) properties[prop] = { multi_select: vals.map(name => ({ name })) };
    }
  }

  const autre = clean(body.autreActivite, 500);
  if (autre) properties['Autre activité'] = { rich_text: [{ text: { content: autre } }] };
  const experience = clean(body.commentaire, 2000);
  if (experience) properties['Commentaire expérience'] = { rich_text: [{ text: { content: experience } }] };
  const remarque = clean(body.remarque, 2000);
  if (remarque) properties['Remarque'] = { rich_text: [{ text: { content: remarque } }] };
  const email = clean(body.email, 200).trim();
  if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) properties['Email'] = { email };
  if (body.newsletter === true) properties['Veut la newsletter'] = { checkbox: true };

  try {
    const r = await fetch('https://api.notion.com/v1/pages', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ parent: { database_id: dbId }, properties }),
    });
    if (!r.ok) {
      const detail = await r.text();
      console.error('Notion error', r.status, detail);
      return res.status(502).json({ error: 'Enregistrement impossible', status: r.status });
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('Notion fetch failed', e);
    return res.status(502).json({ error: 'Enregistrement impossible' });
  }
}
