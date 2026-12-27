# Fundamentals

Plateforme d'éducation financière personnalisée.

## Stack
- **Frontend** : HTML/CSS/JS vanilla (pas de framework)
- **Backend** : [Supabase](https://supabase.com) (Auth + PostgreSQL + RLS)
- **Déploiement** : Netlify (depuis ce repo GitHub)

## Setup

### 1. Supabase
Un seul fichier, à appliquer une fois sur un projet vide, dans l'éditeur SQL de Supabase :
- Supabase Dashboard → SQL Editor → New query → coller le contenu → Run

### 2. Variables
L'adresse du projet et sa clé publique (`sb_publishable_…`) sont dans `supabase.js` ; l'adresse figure aussi dans la CSP de `netlify.toml`. Cette clé est faite pour être visible : ce sont les règles d'accès de `schema.sql` qui protègent les données. La clé secrète (`sb_secret_…`) ne doit jamais entrer dans ce dépôt.

### 3. Auth Google (optionnel)
Supabase → Authentication → Providers → Google → activer + ajouter les credentials OAuth.

## Structure
```
index.html          → Questionnaire d'onboarding (5 étapes)
plan.html           → Plan personnalisé
dashboard.html      → Dashboard progression
auth.html           → Login / Signup
shared.js           → Metadata briques, utilitaires profil, helpers
supabase.js         → Couche data (auth + CRUD Supabase)
feedback-widget.js  → Widget feedback bêta (FAB bas-droite)
brique-*.html       → Modules de formation
schema.sql          → Schéma complet de la base (tables, droits, suppression de compte)
netlify.toml        → Config déploiement Netlify
```
