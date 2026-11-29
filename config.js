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
 *
 * La clé "anon public" est PUBLIQUE : elle est faite pour vivre dans le navigateur,
 * il n'y a aucun risque à la mettre ici. En revanche, ne mets JAMAIS ici la clé
 * "service_role" (secrète).
 */
window.CARDFOLIO_CONFIG = {
  SUPABASE_URL: "",       // ex. "https://abcdxyzproject.supabase.co"
  SUPABASE_ANON_KEY: ""   // la clé "anon public" (longue chaîne commençant souvent par "eyJ...")
};
