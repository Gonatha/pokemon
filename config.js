/* Configuration Cardfolio — synchronisation cloud (optionnelle).
 *
 * Laisse les deux valeurs vides pour garder l'application 100 % locale
 * (aucune synchronisation, aucun compte : tout reste dans le navigateur).
 *
 * Pour activer la sauvegarde en ligne et les comptes :
 *   1. Crée un projet gratuit sur https://supabase.com
 *   2. Dans le projet : Settings → API
 *        - "Project URL"      → copie-la dans SUPABASE_URL
 *        - "Project API keys" → copie la clé "anon public" dans SUPABASE_ANON_KEY
 *   3. Exécute le script supabase-setup.sql (Supabase → SQL Editor → coller → Run)
 *   4. Settings → Authentication → URL Configuration :
 *        - "Site URL"       = l'adresse de ton site (ex. https://gonatha.github.io/pokemon/)
 *        - "Redirect URLs"  = ajoute cette même adresse
 *   5. SITE_URL = cette même adresse publique. Elle sert aux applications des stores
 *      (dossier mobile/) : les liens de partage et les e-mails y pointent vers le site.
 *
 * La clé "anon public" est PUBLIQUE : elle est faite pour vivre dans le navigateur,
 * il n'y a aucun risque à la mettre ici. En revanche, ne mets JAMAIS ici la clé
 * "service_role" (secrète).
 */
window.CARDFOLIO_CONFIG = {
  SITE_URL: "https://gonatha.github.io/pokemon/",
  SUPABASE_URL: "https://uppmuawunkerbptcsgvt.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVwcG11YXd1bmtlcmJwdGNzZ3Z0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0MzY4ODYsImV4cCI6MjExMjAxMjg4Nn0.Z-AQQKgC5g2imSKDIVNKOF22QEstIwalnOwl3B4afqc"   // clé "anon public" (publique, faite pour le navigateur)
};
