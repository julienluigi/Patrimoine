// Contenu du guide de l'application (écran « Guide », js/screens/guide.ts). Texte simple, pour quelqu'un qui n'y connaît rien.
// Une rubrique = un titre, une phrase qui résume, puis des sections : texte, étapes numérotées (steps) ou « bon à savoir » (tips).
// Les balises <b> sont permises dans les textes (contenu écrit ici, jamais saisi par l'utilisateur).
// screens : écrans dont le bouton « ? » ouvre cette rubrique. related : rubriques proposées en bas de l'article.

interface GuideSection { title?: string; text?: string; steps?: string[]; tips?: string[] }
interface GuideArticle { id: string; title: string; sub: string; summary: string; screens: string[]; open?: string; sections: GuideSection[]; related: string[] }

const GUIDE_ARTICLES: readonly GuideArticle[] = [
  { id: 'start', title: 'Premiers pas', sub: "Démarrer, lire l'accueil", screens: ['dashboard'], open: 'dashboard',
    summary: "L'appli rassemble tout ce que tu possèdes et tout ce que tu dois, pour voir en un coup d'œil ton <b>patrimoine net</b>.",
    sections: [
      { text: "Au premier lancement, l'appli montre des <b>données de démonstration</b> pour la découvrir. Quand tu ajoutes ton premier compte, elle te propose de repartir de zéro avec tes vraies données." },
      { title: "Ce que montre l'accueil", text: "En haut, ton patrimoine net : tout ce que tu possèdes (comptes, placements, biens) moins ce que tu dois (crédits). Dessous, son évolution, puis « À surveiller » : ce qui demande ton attention (une échéance, un cours qui n'est plus à jour…)." },
      { title: 'Se repérer', steps: ["La <b>barre du bas</b> mène aux écrans principaux. Tu peux la personnaliser depuis le menu ☰.", "Le <b>menu ☰</b> (en haut à droite) donne accès à tous les écrans, aux réglages et à la sauvegarde.", "Le <b>?</b> en haut de chaque écran ouvre ce guide à la bonne page."] },
      { tips: ["L'œil du menu (« Masquer ») cache tous les montants : pratique dans les transports.", "Tes données restent sur ton téléphone. Pense à faire une sauvegarde de temps en temps (voir « Sauvegarde et confidentialité »)."] },
    ], related: ['accounts', 'backup', 'glossary'] },

  { id: 'accounts', title: 'Comptes', sub: 'Créer et organiser tes comptes', screens: ['comptes', 'account'], open: 'comptes',
    summary: "Un compte, c'est un endroit où est ton argent : compte courant, livret, PEA, assurance-vie, compte-titres, plateforme crypto…",
    sections: [
      { title: 'Ajouter un compte', steps: ["Va dans <b>Comptes</b> et touche <b>+</b>.", "Donne-lui un nom (« Livret A », « PEA Boursorama »…), choisis son type et sa devise.", "Pour un compte d'épargne ou un compte courant, indique son solde. Pour un compte de placements, ajoute ensuite tes positions (voir « Positions et mouvements »)."] },
      { title: 'Compte à plusieurs', text: "Pour un compte joint, indique <b>ta part</b> (par exemple 50 %) : seule ta part compte dans ton patrimoine." },
      { title: 'Compte observateur', text: "Un compte <b>observateur</b> est suivi mais ne compte pas dans ton patrimoine (le compte d'un enfant, un ancien compte…). Menu ⋯ du compte › « Passer en observateur »." },
      { tips: ["Tu peux regrouper et réordonner les comptes : appui long sur un compte pour le déplacer.", "Un compte peut aussi se mettre à jour tout seul : voir « Comptes automatiques »."] },
    ], related: ['positions', 'auto', 'glossary'] },

  { id: 'positions', title: 'Positions et mouvements', sub: 'Achats, ventes, apports, dividendes', screens: ['stock', 'watchstock'],
    summary: "Une <b>position</b>, c'est un titre que tu détiens (une action, un ETF, une crypto…). Un <b>mouvement</b>, c'est ce qui le fait bouger : achat, vente, dividende.",
    sections: [
      { title: 'Ajouter une position', steps: ['Ouvre le compte, puis touche <b>+</b> à côté des positions.', "Cherche le titre par son nom ou son code (ISIN, ticker).", "Indique la quantité, le prix d'achat et la date : l'appli calcule ton prix de revient et ta plus-value."] },
      { title: 'Les mouvements du compte', text: "Dans la fiche d'une position : « + Ajouter un mouvement » pour un achat, une vente ou un dividende. Pour l'argent qui entre ou sort du compte : « Apport / Retrait ». Un <b>apport</b>, c'est de l'argent que tu verses de ta poche ; il sert à calculer ta vraie performance." },
      { title: 'Les cours', text: "Les cours se mettent à jour tout seuls (bouton Actualiser du menu). Si un titre n'est pas trouvé, il apparaît dans « Non synchro » : tu peux choisir le bon titre ou saisir un prix à la main." },
      { tips: ["« Régulariser les liquidités » corrige le solde d'un compte sans le compter comme un apport ni un retrait.", "Tu peux importer tous tes mouvements d'un coup depuis un fichier : voir « Importer et exporter »."] },
    ], related: ['stale', 'import', 'glossary'] },

  { id: 'dca', title: 'Investissement programmé (DCA)', sub: 'Investir un peu, régulièrement', screens: ['dca'], open: 'dca',
    summary: "Investir <b>la même somme à date fixe</b>, par exemple 200 € le 5 de chaque mois, quel que soit le cours. On dit aussi DCA.",
    sections: [
      { text: "Tu achètes plus de parts quand c'est bas, moins quand c'est haut : ton prix moyen se lisse et tu n'as pas à chercher « le bon moment »." },
      { title: 'Programmer un investissement', steps: ["Menu ☰ › <b>Investissement programmé</b> (ou DCA) › <b>+ Nouveau</b>.", 'Choisis le ou les titres, le compte de chacun et le montant.', 'Choisis la fréquence (chaque mois, chaque semaine…) et le jour.', "Le jour venu, l'appli te le rappelle : tu valides avec « C'est fait » et l'achat est ajouté au compte."] },
      { title: "La case « apport »", text: "En validant, coche « apport » si l'argent vient de ta poche (un virement depuis ton compte courant) : il compte alors comme argent versé, pas comme gain." },
      { tips: ["L'appli ne passe pas l'ordre chez ta banque : elle te le rappelle et l'enregistre. L'ordre se passe chez ton courtier, ou s'y programme une fois pour toutes.", "La projection de la Synthèse montre où peuvent te mener tes investissements programmés, et si tes objectifs de patrimoine sont atteignables."] },
    ], related: ['synthesis', 'positions', 'glossary'] },

  { id: 'immo', title: 'Immobilier et crédits', sub: 'Biens, crédits, capital restant', screens: ['immo', 'immodetail', 'creditdetail'], open: 'immo',
    summary: "Un bien compte pour sa valeur <b>moins ce qu'il reste à rembourser</b> sur ses crédits : c'est la part qui est vraiment à toi.",
    sections: [
      { title: 'Ajouter un bien et son crédit', steps: ['Menu ☰ › <b>Immo & crédits</b> › <b>Nouveau bien</b>.', "Indique le prix, la date d'achat, les frais, et ta part si vous êtes plusieurs.", 'Ajoute son ou ses crédits : montant emprunté, taux, durée, date de la première échéance.'] },
      { title: 'Les types de crédit', text: "<b>Amortissable</b> : la mensualité rembourse un peu de capital chaque mois (le cas le plus courant). <b>In fine</b> : on ne paie que les intérêts, le capital se rembourse d'un coup à la fin. <b>À paliers</b> : la mensualité change en cours de prêt (souvent pour lisser plusieurs crédits)." },
      { title: 'Ce que tu lis sur la fiche', text: "La mensualité, le <b>capital restant dû</b> (ce qu'il reste à rembourser), la part du bien déjà remboursée et le tableau d'amortissement mois par mois." },
      { tips: ["Les autres crédits (auto, consommation…) s'ajoutent au même endroit : ils sont déduits de ton patrimoine.", "Le simulateur de remboursement anticipé montre ce que tu économises en remboursant plus tôt."] },
    ], related: ['synthesis', 'glossary'] },

  { id: 'synthesis', title: 'Synthèse', sub: "Où est ton argent, quels risques", screens: ['analysis'], open: 'analysis',
    summary: "La Synthèse répond à deux questions : <b>où est mon argent</b>, et <b>est-il bien réparti</b> ?",
    sections: [
      { title: 'Ce que tu y trouves', steps: ['<b>Patrimoine</b> : ce que tu as, ce que tu dois, et la part de chacun.', "<b>Où est ton argent</b> : des blocs d'autant plus grands que la somme est grande, par type de placement ou par compte.", "<b>Exposition</b> : la répartition par pays, par secteur et par devise.", "<b>Allocation cible</b> : la répartition que tu vises, et l'écart avec la tienne.", '<b>Projection</b> : où peut mener ton patrimoine dans 1 à 20 ans.'] },
      { title: 'Allocation cible', text: "Indique la part que tu veux dans chaque type d'actif (par exemple 10 % de liquidités, 60 % d'ETF…). La Synthèse montre alors, pour chacun, s'il faut <b>renforcer</b> (en bleu) ou <b>alléger</b> (en orange), et de combien." },
      { tips: ["Pas d'idée de la bonne répartition ? Le profil investisseur peut t'en proposer une (voir « Profil investisseur »).", "Pour te rapprocher de ta cible, oriente tes prochains versements plutôt que de vendre."] },
    ], related: ['profile', 'dca', 'glossary'] },

  { id: 'profile', title: 'Profil investisseur', sub: 'Quelle part de risque te convient', screens: ['profile', 'basics'],
    summary: "Quelques questions sur ton âge, ton horizon et ta réaction aux baisses donnent ton <b>profil</b> et une allocation cible conseillée.",
    sections: [
      { text: "Quatre profils, du plus prudent au plus offensif : ils diffèrent par la part d'<b>actifs risqués</b> (actions, ETF, crypto). Plus tu approches de la retraite, plus cette part est limitée, même si les baisses ne te font pas peur." },
      { title: 'Les règles de base', steps: ["Une <b>épargne de précaution</b> d'abord : 3 à 6 mois de dépenses, disponibles tout de suite.", "N'investir en Bourse que l'argent dont tu n'as pas besoin avant 5 ans.", "<b>Diversifier</b> : aucune ligne au-delà de 10 à 15 % de tes placements.", "Limiter le spéculatif (crypto…) à 5 à 10 % du patrimoine."] },
      { tips: ["L'allocation proposée est une indication générale, pas un conseil personnalisé : tu peux toujours la modifier.", "La pyramide du patrimoine se construit du bas (sécurité) vers le haut (spéculation)."] },
    ], related: ['synthesis', 'glossary'] },

  { id: 'orders', title: 'Ordres et alertes', sub: "Être prévenu d'un cours", screens: ['orders'], open: 'orders',
    summary: "Une <b>alerte de prix</b> te prévient quand un titre passe un seuil ; un <b>ordre</b> garde la trace d'un ordre passé chez ton courtier.",
    sections: [
      { title: 'Créer une alerte', steps: ['Menu ☰ › <b>Ordres</b> › <b>Nouvelle alerte de prix</b>.', "Choisis le titre (même si tu ne l'as pas encore), le sens (au-dessus / en dessous) et le prix.", "L'alerte se déclenche quand les cours sont actualisés, appli ouverte."] },
      { title: 'Suivre un ordre', text: "Après avoir passé un ordre limite chez ton courtier, ajoute-le ici. Quand il est exécuté, « Exécuté ✓ » ajoute le mouvement au compte." },
      { tips: ['La pastille rouge du menu compte les ordres en cours, les alertes déclenchées et les investissements programmés à valider.'] },
    ], related: ['positions', 'dca'] },

  { id: 'stale', title: 'Titres non synchronisés', sub: 'Quand un cours ne se met pas à jour', screens: ['stale'], open: 'stale',
    summary: "Un titre est « non synchro » quand l'appli ne trouve pas son cours : sa valeur n'est alors plus à jour.",
    sections: [
      { steps: ['Menu ☰ › <b>Non synchro</b> : la liste des titres concernés.', "Touche un titre et choisis le bon dans la liste proposée : le cours revient tout de suite.", "S'il n'existe nulle part (fonds non coté…), saisis un prix à la main et mets-le à jour de temps en temps."] },
    ], related: ['positions'] },

  { id: 'auto', title: 'Comptes automatiques', sub: 'Relier une plateforme ou une adresse', screens: [],
    summary: "Un compte peut se mettre à jour <b>tout seul</b>, en lecture seule, depuis une plateforme (eToro…) ou une adresse crypto publique.",
    sections: [
      { title: 'Relier un compte', steps: ["Pendant la création du compte, touche le lien discret sous « Créer le compte ».", 'Choisis la plateforme ou « Adresse publique ».', "Colle la clé de lecture de la plateforme (les étapes pour la trouver sont indiquées) ou ton adresse publique."] },
      { tips: ["Lecture seule : l'appli ne peut ni acheter, ni vendre, ni retirer.", "Ne donne jamais ta phrase de récupération ni ta clé privée de portefeuille : seulement l'adresse publique.", "Les clés restent sur ton téléphone et ne sont jamais incluses dans les sauvegardes."] },
    ], related: ['accounts', 'backup'] },

  { id: 'import', title: 'Importer et exporter', sub: 'Fichiers CSV de ta banque', screens: [],
    summary: "Un fichier CSV permet d'ajouter d'un coup tous tes mouvements, ou de récupérer tes données dans un tableur.",
    sections: [
      { steps: ['Réglages › <b>Importer CSV</b>.', 'Choisis le fichier exporté par ta banque ou ton courtier, puis le compte de destination.', "Vérifie le récapitulatif : les opérations déjà présentes sont repérées et ignorées."] },
      { tips: ["L'import ne bloque jamais : ce qui semble incohérent est signalé « À surveiller », à corriger ensuite.", 'Réglages › <b>Exporter CSV</b> donne tous tes comptes, biens et crédits dans un seul fichier.'] },
    ], related: ['positions', 'backup'] },

  { id: 'backup', title: 'Sauvegarde et confidentialité', sub: 'Ne rien perdre, protéger tes données', screens: ['settings'], open: 'settings',
    summary: "Tes données restent <b>sur ce téléphone</b> : personne d'autre ne les voit, mais une sauvegarde évite de tout perdre.",
    sections: [
      { title: 'Sauvegarder', steps: ['Menu ☰ › <b>Sauvegarder mes données</b>.', "Choisis où l'enregistrer (fichier, cloud…). L'appli te rappelle quand la dernière sauvegarde date un peu.", 'Pour revenir en arrière ou changer de téléphone : Réglages › <b>Restaurer une sauvegarde</b>.'] },
      { title: 'Protéger', text: "Réglages › <b>Verrouillage par code</b> (et biométrie si ton téléphone le permet). L'œil du menu cache tous les montants d'un geste." },
    ], related: ['start', 'import'] },

  { id: 'search', title: 'Recherche et titres suivis', sub: "Trouver un titre, suivre un cours", screens: ['recherche'], open: 'recherche',
    summary: "La Recherche trouve un compte, une position ou un mouvement, et permet de <b>suivre un titre</b> sans le posséder.",
    sections: [
      { steps: ['Tape un nom, un code ou un montant : les comptes, positions et mouvements correspondants s\'affichent.', "« Ajouter un titre suivi » : son cours est actualisé comme les autres, et tu peux y poser une alerte."] },
    ], related: ['orders', 'positions'] },
];

// Lexique : mots du patrimoine expliqués simplement (affichés dans l'ordre alphabétique)
const GUIDE_GLOSSARY: readonly [string, string][] = (<[string, string][]>[
  ['Action', "Une part d'une entreprise. Son prix monte et descend avec la Bourse ; elle peut verser des dividendes."],
  ['Actif risqué', "Un placement dont la valeur peut baisser fortement : actions, ETF, crypto. En échange, il peut rapporter plus sur le long terme."],
  ['Allocation cible', "La répartition que tu vises entre les types de placements (liquidités, fonds euros, ETF…). La Synthèse compare la tienne à cette cible."],
  ['Apport', "De l'argent que tu verses de ta poche sur un compte. Il ne compte pas comme un gain."],
  ['Assurance-vie', "Une enveloppe d'épargne qui peut contenir un fonds euros (garanti) et des unités de compte (risquées). Fiscalité allégée après 8 ans."],
  ['Capital restant dû', "Ce qu'il te reste à rembourser sur un crédit, hors intérêts futurs."],
  ['Compte-titres (CTO)', "Un compte pour acheter des actions, ETF, obligations du monde entier, sans plafond ni avantage fiscal."],
  ['Crypto', "Une monnaie numérique (Bitcoin, Ethereum…). Très volatile : à garder pour une petite part du patrimoine."],
  ['Diversification', "Répartir son argent sur beaucoup de placements différents pour qu'une mauvaise nouvelle n'emporte pas tout."],
  ['Dividende', "La part des bénéfices qu'une entreprise reverse à ses actionnaires."],
  ['Épargne de précaution', "L'argent mis de côté pour les imprévus : 3 à 6 mois de dépenses, disponibles tout de suite (livret)."],
  ['ETF', "Un fonds qui suit un indice (par exemple les 1 500 plus grandes entreprises mondiales). Diversifié et peu coûteux d'un seul achat."],
  ['Fonds euros', "Le support garanti de l'assurance-vie : le capital ne baisse pas, le rendement est modeste."],
  ['In fine', "Un crédit dont on ne paie que les intérêts chaque mois ; le capital se rembourse en une fois à la fin."],
  ['Investissement programmé (DCA)', "Investir la même somme à date fixe, quel que soit le cours, pour lisser son prix d'achat."],
  ['Livret réglementé', "Livret A, LDDS, LEP… Taux fixé par l'État, argent disponible à tout moment, sans impôt."],
  ['Obligation', "Un prêt à un État ou une entreprise, qui verse des intérêts. Moins risqué que les actions."],
  ['PEA', "Plan d'épargne en actions : pour des actions européennes, avec un avantage fiscal après 5 ans. Versements plafonnés à 150 000 €."],
  ['Patrimoine net', "Tout ce que tu possèdes moins tout ce que tu dois."],
  ['Plus-value', "Le gain sur un placement. Latente : tant que tu ne vends pas. Réalisée : une fois vendu."],
  ['PRU', "Prix de revient unitaire : le prix moyen auquel tu as acheté un titre, frais compris."],
  ['SCPI', "Des parts d'immobilier (bureaux, commerces…) gérées par une société, qui versent des loyers."],
  ['Taux d\'endettement', "La part de tes revenus, ou de ton patrimoine, consacrée aux dettes."],
  ['Volatilité', "L'ampleur des hausses et des baisses d'un placement. Plus elle est forte, plus le placement est risqué."],
]).sort((a, b) => a[0].localeCompare(b[0], 'fr'));

// Rubrique du guide pour un écran (bouton « ? ») ; null → accueil du guide
function guideArticleFor(screen: string) {
  return GUIDE_ARTICLES.find(a => a.screens.includes(screen)) || null;
}
// Texte sans balises, en minuscules et sans accents : recherche tolérante (« pru » trouve « PRU », « epargne » trouve « épargne »)
function guideNorm(s: string) {
  return String(s || '').replace(/<[^>]+>/g, ' ').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
// Recherche dans les rubriques (titre, résumé, sections) et le lexique → { articles, terms } ; tous les mots doivent figurer,
// chacun au DÉBUT d'un mot du texte (« pru » trouve « PRU », pas « emprunté » ; « credit » trouve « crédits »)
function guideSearch(q: string) {
  const words = guideNorm(q).split(/[^a-z0-9]+/).filter(Boolean);
  if (!words.length) return { articles: [] as GuideArticle[], terms: [] as (readonly [string, string])[] };
  const res = words.map(w => new RegExp('(^|[^a-z0-9])' + w));
  const hit = (txt: string) => { const t = guideNorm(txt); return res.every(r => r.test(t)); };
  const articleText = (a: GuideArticle) => [a.title, a.sub, a.summary, ...a.sections.flatMap(s => [s.title || '', s.text || '', ...(s.steps || []), ...(s.tips || [])])].join(' ');
  return { articles: GUIDE_ARTICLES.filter(a => hit(articleText(a))), terms: GUIDE_GLOSSARY.filter(([t, d]) => hit(t + ' ' + d)) };
}
