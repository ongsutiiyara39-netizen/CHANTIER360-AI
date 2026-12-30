import 'dotenv/config';
import express, { type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '12mb' }));

const geminiKey = process.env.GEMINI_API_KEY || '';
const ai: GoogleGenAI | null = geminiKey
  ? new GoogleGenAI({
      apiKey: geminiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const MODEL = 'gemini-helium';

function ensureAi(res: Response): GoogleGenAI | null {
  if (!ai) {
    res.status(503).json({
      error: "L'assistant IA n'est pas configuré sur le serveur. Vérifiez la variable GEMINI_API_KEY dans Settings > Secrets.",
    });
    return null;
  }
  return ai;
}

const chatSchema = z.object({
  message: z.string().min(1).max(4000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(8000),
      })
    )
    .max(20)
    .optional(),
  context: z.record(z.string(), z.unknown()).optional(),
  role: z.enum(['public', 'dg', 'chef_chantier']).optional(),
});

app.post('/api/ai/chat', async (req, res) => {
  const client = ensureAi(res);
  if (!client) return;
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Requête invalide.', details: parsed.error.flatten() });
  }
  try {
    const { message, history = [], context = {}, role = 'public' } = parsed.data;
    const systemInstruction = `Tu es CHANTIER360 AI, un assistant expert en génie civil, métrés, déboursés secs, DQE et gestion de chantiers BTP (adapté au Bénin et à l'Afrique de l'Ouest, devise FCFA).
Règles strictes et non négociables :
1. Réponds exclusivement en français professionnel, clair et structuré.
2. Utilise UNIQUEMENT les données réelles fournies dans le contexte JSON ci-dessous. N'INVENTE JAMAIS un chiffre, une dépense, une quantité, une date, un fournisseur ou une validation.
3. Distingue systématiquement : [DONNÉES ENREGISTRÉES], [ESTIMATIONS / ANALYSE] et [INFORMATIONS MANQUANTES].
4. Si une information n'est pas présente dans le contexte, dis-le clairement et indique quelles données doivent être saisies.
5. Les calculs de métrés, coûts et structures doivent être vérifiés par le moteur déterministe et validés par un ingénieur / responsable humain. Tu ne valides jamais automatiquement une dépense, un métré ou un paiement.
Profil connecté : ${role}.
Données autorisées accessibles à l'utilisateur :
${JSON.stringify(context).slice(0, 18000)}`;

    const inputSteps = [
      ...history.slice(-8).map((h) => ({
        type: (h.role === 'user' ? 'user_input' : 'model_output') as 'user_input' | 'model_output',
        content: [{ type: 'text' as const, text: h.content }],
      })),
      { type: 'user_input' as const, content: [{ type: 'text' as const, text: message }] },
    ];

    const interaction = await client.interactions.create({
      model: MODEL,
      system_instruction: systemInstruction,
      input: history.length > 0 ? inputSteps : message,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    return res.json({ reply: interaction.output_text || 'Aucune réponse générée.' });
  } catch (err) {
    console.error('AI chat error:', err);
    const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) || 500 : 500;
    const message = err instanceof Error ? err.message : 'Erreur du service IA.';
    return res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
  }
});

const reportSchema = z.object({
  periodType: z.enum(['journalier', 'hebdomadaire', 'mensuel']),
  projectName: z.string().min(1).max(200),
  dateRange: z.string().min(1).max(120),
  data: z.record(z.string(), z.unknown()),
});

app.post('/api/ai/generate-report', async (req, res) => {
  const client = ensureAi(res);
  if (!client) return;
  const parsed = reportSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Données de rapport invalides.' });
  }
  try {
    const { periodType, projectName, dateRange, data } = parsed.data;
    const interaction = await client.interactions.create({
      model: MODEL,
      system_instruction: `Tu es ingénieur BTP rédacteur de rapports de chantier pour CHANTIER360 AI.
Rédige un rapport ${periodType} complet, structuré et professionnel en français (sections claires : 1. Synthèse de la période, 2. Effectifs & pointages, 3. Travaux exécutés & quantités, 4. Matériaux consommés & état des stocks, 5. Situation financière / dépenses, 6. Difficultés, incidents & risques, 7. Recommandations et prévisions).
Règle absolue : N'invente AUCUNE donnée absente du JSON fourni. Mentionne explicitement "Donnée non renseignée" lorsqu'un champ manque. Termine par une mention indiquant que ce rapport est un projet à relire et valider par le chef chantier / DG.`,
      input: `Chantier : ${projectName}\nPériode : ${dateRange}\nDonnées enregistrées :\n${JSON.stringify(data).slice(0, 18000)}`,
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    return res.json({ report: interaction.output_text || '' });
  } catch (err) {
    console.error('AI report error:', err);
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur génération rapport.' });
  }
});

const photoSchema = z.object({
  imageBase64: z.string().min(10).max(10_000_000),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  prompt: z.string().max(1500).optional(),
  projectContext: z.string().max(1000).optional(),
});

app.post('/api/ai/analyze-photo', async (req, res) => {
  const client = ensureAi(res);
  if (!client) return;
  const parsed = photoSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Image invalide ou trop volumineuse.' });
  }
  try {
    const cleanBase64 = parsed.data.imageBase64.replace(/^data:image\/[a-z]+;base64,/, '');
    const interaction = await client.interactions.create({
      model: MODEL,
      system_instruction: `Tu es assistant d'inspection visuelle BTP pour CHANTIER360 AI.
Analyse la photo de chantier fournie et réponds en français structuré :
- Travaux et éléments constructifs visiblement observables
- Défauts ou anomalies visuellement observables (fissures apparentes, alignement, stockage, EPI)
- Points de contrôle / inspection recommandés
- Légende proposée et lot probable
Rappelle obligatoirement à la fin qu'une photographie ne certifie jamais la résistance structurelle, la qualité interne du béton, le ferraillage caché ni la conformité réglementaire.`,
      input: [
        { type: 'image', mime_type: parsed.data.mimeType, data: cleanBase64 },
        {
          type: 'text',
          text: `${parsed.data.prompt || 'Analyse cette photo de chantier.'}\nContexte : ${parsed.data.projectContext || 'Non précisé'}`,
        },
      ],
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    return res.json({ analysis: interaction.output_text || '' });
  } catch (err) {
    console.error('AI photo error:', err);
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur analyse photo.' });
  }
});

const comparePhotosSchema = z.object({
  beforeBase64: z.string().min(10).max(10_000_000),
  beforeMime: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  afterBase64: z.string().min(10).max(10_000_000),
  afterMime: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  beforeDate: z.string().max(40).optional(),
  afterDate: z.string().max(40).optional(),
  projectContext: z.string().max(1000).optional(),
});

app.post('/api/ai/compare-photos', async (req, res) => {
  const client = ensureAi(res);
  if (!client) return;
  const parsed = comparePhotosSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Images invalides ou trop volumineuses.' });
  }
  try {
    const cleanBefore = parsed.data.beforeBase64.replace(/^data:image\/[a-z]+;base64,/, '');
    const cleanAfter = parsed.data.afterBase64.replace(/^data:image\/[a-z]+;base64,/, '');
    const interaction = await client.interactions.create({
      model: MODEL,
      system_instruction: `Tu es ingénieur d'inspection BTP effectuant une comparaison temporelle AVANT / APRÈS entre deux photographies d'un même chantier pour CHANTIER360 AI.
Structure ta réponse en français :
1. Changements visuels constatés (éléments ajoutés, élevés, terminés ou modifiés)
2. État apparent des matériaux, de l'organisation et de la sécurité (EPI, stockage)
3. Estimation indicative de progression visuelle (en précisant qu'elle DOIT être confirmée par métré réel du chef chantier)
4. Points de contrôle qualité recommandés
Rappelle obligatoirement à la fin qu'une comparaison photo ne certifie jamais la résistance structurelle, la qualité interne du béton, le ferraillage caché ni la conformité réglementaire.`,
      input: [
        { type: 'text', text: `Photo AVANT (${parsed.data.beforeDate || 'date non précisée'}) :` },
        { type: 'image', mime_type: parsed.data.beforeMime, data: cleanBefore },
        { type: 'text', text: `Photo APRÈS (${parsed.data.afterDate || 'date non précisée'}) :` },
        { type: 'image', mime_type: parsed.data.afterMime, data: cleanAfter },
        { type: 'text', text: `Contexte chantier : ${parsed.data.projectContext || 'Non précisé'}. Compare l'avancement visuel entre ces deux prises de vue.` },
      ],
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    return res.json({ comparison: interaction.output_text || '' });
  } catch (err) {
    console.error('AI compare-photos error:', err);
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur comparaison photo.' });
  }
});

app.post('/api/ai/analyze-plan', async (req, res) => {
  const client = ensureAi(res);
  if (!client) return;
  const parsed = photoSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Plan image invalide.' });
  }
  try {
    const cleanBase64 = parsed.data.imageBase64.replace(/^data:image\/[a-z]+;base64,/, '');
    const interaction = await client.interactions.create({
      model: MODEL,
      system_instruction: `Tu es ingénieur métreur BTP analysant un plan architectural ou technique importé dans CHANTIER360 AI.
Identifie en français structuré :
1. Type de plan probable (architecture, fondation, structure, coupe, façade, toiture)
2. Pièces, axes, ouvertures et éléments constructifs lisibles
3. Cotes ou échelle explicitement lisibles (uniquement si vraiment lisibles !)
4. Informations MANQUANTES ou illisibles à confirmer par l'utilisateur avant métré
RÈGLE IMPÉRATIVE : N'invente JAMAIS une cote, une épaisseur, une hauteur ou une échelle absente. Indique clairement les incertitudes et le niveau de confiance.`,
      input: [
        { type: 'image', mime_type: parsed.data.mimeType, data: cleanBase64 },
        {
          type: 'text',
          text: parsed.data.prompt || 'Décris les éléments visibles de ce plan et signale les cotes ou paramètres manquants.',
        },
      ],
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    return res.json({ analysis: interaction.output_text || '' });
  } catch (err) {
    console.error('AI plan error:', err);
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur analyse plan.' });
  }
});

const draftDocSchema = z.object({
  docType: z.string().min(1).max(120),
  companyName: z.string().max(160).optional(),
  projectName: z.string().max(180).optional(),
  recipient: z.string().max(160).optional(),
  details: z.string().min(1).max(3000),
});

app.post('/api/ai/draft-document', async (req, res) => {
  const client = ensureAi(res);
  if (!client) return;
  const parsed = draftDocSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Paramètres de document invalides.' });
  }
  try {
    const { docType, companyName, projectName, recipient, details } = parsed.data;
    const interaction = await client.interactions.create({
      model: MODEL,
      system_instruction: `Tu es assistant administratif et juridique BTP (droit et pratiques de chantier au Bénin / zone OHADA). Rédige un projet de document professionnel en français prêt à être relu, modifié et signé. N'invente pas de numéros de contrat ou montants non fournis : utilise des champs [À COMPLÉTER].`,
      input: `Type de document : ${docType}\nEntreprise : ${companyName || '[À COMPLÉTER]'}\nChantier : ${projectName || '[À COMPLÉTER]'}\nDestinataire : ${recipient || '[À COMPLÉTER]'}\nÉléments clés :\n${details}`,
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    return res.json({ draft: interaction.output_text || '' });
  } catch (err) {
    console.error('AI draft doc error:', err);
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur rédaction document.' });
  }
});

const predictSchema = z.object({
  snapshot: z.record(z.string(), z.unknown()),
});

app.post('/api/ai/predict', async (req, res) => {
  const client = ensureAi(res);
  if (!client) return;
  const parsed = predictSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Snapshot invalide.' });
  }
  try {
    const interaction = await client.interactions.create({
      model: MODEL,
      system_instruction: `Tu es analyste prédictif BTP. Analyse strictement le snapshot JSON des données réelles de l'entreprise/chantier et retourne une liste JSON d'alertes et recommandations réalistes, chiffrées uniquement à partir des données fournies. Indique toujours la source et l'incertitude.`,
      input: JSON.stringify(parsed.data.snapshot).slice(0, 18000),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            synthese: { type: 'string' },
            risques: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  categorie: { type: 'string' },
                  gravite: { type: 'string' },
                  titre: { type: 'string' },
                  justification: { type: 'string' },
                  recommandation: { type: 'string' },
                  incertitude: { type: 'string' },
                },
                required: ['categorie', 'gravite', 'titre', 'justification', 'recommandation', 'incertitude'],
              },
            },
          },
          required: ['synthese', 'risques'],
        },
      },
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    const text = interaction.output_text?.trim() || '{}';
    return res.json(JSON.parse(text));
  } catch (err) {
    console.error('AI predict error:', err);
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur analyse prédictive.' });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, aiConfigured: Boolean(ai) });
});

// Vite middleware in development, static dist in production
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const args = process.argv.slice(2);
  const getArg = (flag: string): string | undefined => {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : undefined;
  };
  const port = Number(getArg('--port') || process.env.PORT) || 3000;
  const host = getArg('--host') || '0.0.0.0';
  app.listen(port, host, () => {
    console.log(`CHANTIER360 AI server listening on http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
