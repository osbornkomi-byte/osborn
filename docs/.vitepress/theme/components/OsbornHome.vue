<script setup lang="ts">
import { withBase } from 'vitepress';
import {
  ArrowRight,
  CheckCircle2,
  GitBranch,
  KeyRound,
  RefreshCw,
  Rocket,
  SearchCode,
  ShieldCheck,
} from 'lucide-vue-next';
import CopyableCommand from './CopyableCommand.vue';
import heroTerminalImage from '../../../b.png';
import authorPhoto from '../../../cc.jpeg';

const features = [
  {
    title: 'Analyse automatique de projet',
    desc: 'Identifie la structure du projet, plus de 20 frameworks et langages, l’état Git, les dépôts distants et les dossiers volumineux sans modifier aucun fichier.',
    link: '/features/project-analysis',
    cta: 'Découvrir l’analyse',
    icon: SearchCode,
  },
  {
    title: 'Authentification GitHub sans configuration',
    desc: 'Connectez-vous immédiatement via GitHub Device Flow grâce à l’application OAuth officielle intégrée à OSBORN : aucun Client ID manuel, aucun Client Secret et aucun token à copier.',
    link: '/guide/authentication',
    cta: 'Voir l’authentification',
    icon: KeyRound,
  },
  {
    title: 'Première publication sur GitHub',
    desc: 'Parcours guidé du dossier local vers GitHub : détection des secrets, suggestions .gitignore non destructives, initialisation Git, création du dépôt et envoi HTTPS sécurisé.',
    link: '/features/github-publication',
    cta: 'Publier un projet',
    icon: Rocket,
  },
  {
    title: 'Mises à jour sécurisées',
    desc: 'Consultez les fichiers modifiés, ajoutés, supprimés et renommés, affichez un aperçu du diff filtré, détectez les divergences distantes et synchronisez sans jamais forcer le push.',
    link: '/features/repository-update',
    cta: 'Mettre à jour un dépôt',
    icon: RefreshCw,
  },
  {
    title: 'Gestion des branches Git',
    desc: 'Listez les branches locales, distantes et non fusionnées, créez, changez de branche en sécurité, fusionnez avec détection des conflits, publiez et supprimez proprement.',
    link: '/features/branch-management',
    cta: 'Gérer les branches',
    icon: GitBranch,
  },
  {
    title: 'Garde-fous de sécurité intégrés',
    desc: 'Stockage des sessions dans le trousseau du système (@napi-rs/keyring), authentification GIT_ASKPASS éphémère, détection locale des secrets et refus strict des commandes Git destructrices.',
    link: '/security/',
    cta: 'Consulter la sécurité',
    icon: ShieldCheck,
  },
];

const steps = [
  {
    num: '01',
    title: 'Installez une seule fois',
    desc: 'Installez osborn-cli globalement avec npm sur Windows, macOS ou Linux (Node.js ≥ 22.12.0).',
    code: 'npm install -g osborn-cli',
  },
  {
    num: '02',
    title: 'Lancez dans n’importe quel projet',
    desc: 'OSBORN analyse automatiquement votre répertoire courant et affiche l’état réel du dépôt Git et des technologies.',
    code: 'osborn',
  },
  {
    num: '03',
    title: 'Connectez-vous via Device Flow',
    desc: 'Validez un code temporaire sur github.com/login/device. Votre session reste dans le trousseau sécurisé de votre système.',
    code: 'osborn auth',
  },
  {
    num: '04',
    title: 'Publiez, mettez à jour et gérez vos branches',
    desc: 'Suivez des menus interactifs clairs avec confirmations et vérification des secrets avant chaque envoi.',
    code: 'osborn publish',
  },
];

const advantages = [
  {
    title: 'Aucune commande Git à mémoriser',
    desc: 'Naviguez dans des menus interactifs clairs au clavier (flèches et Entrée) au lieu de retenir des options complexes ou la syntaxe des dépôts distants.',
  },
  {
    title: 'Prêt à l’emploi dès l’installation',
    desc: 'Le Client ID OAuth GitHub officiel est intégré au package : les utilisateurs n’ont jamais à créer d’application OAuth ni à configurer de variable d’environnement.',
  },
  {
    title: 'Vos secrets restent sur votre machine',
    desc: 'Détecte localement les fichiers .env, clés privées et jetons avant chaque push, n’affiche jamais leur valeur et n’écrit jamais de token dans .git/config.',
  },
  {
    title: 'Non destructif par conception',
    desc: 'OSBORN n’exécute jamais automatiquement git push --force, git reset --hard, git clean -fd ou git branch -D. Votre historique Git reste protégé.',
  },
];

const quickLinks = [
  {
    title: 'Guide de démarrage',
    desc: 'Prérequis, installation globale via npm, prise en main rapide et authentification GitHub.',
    link: '/guide/introduction',
  },
  {
    title: 'Fonctionnalités détaillées',
    desc: 'Fonctionnement étape par étape de l’analyse, de la publication, des mises à jour et des branches.',
    link: '/features/project-analysis',
  },
  {
    title: 'Référence des commandes CLI',
    desc: 'Tableau filtrable et options vérifiées pour osborn, analyze, auth, publish, update et branches.',
    link: '/commands/',
  },
  {
    title: 'Sécurité et confidentialité',
    desc: 'Trousseau système, authentification GIT_ASKPASS éphémère, détection des secrets et signalement.',
    link: '/security/',
  },
  {
    title: 'Architecture et contribution',
    desc: 'Architecture modulaire TypeScript, installation locale, suite de 108 tests automatisés et Pull Requests.',
    link: '/development/architecture',
  },
  {
    title: 'FAQ et dépannage',
    desc: 'Réponses aux questions fréquentes sur Node.js, les trousseaux système et GitHub Device Flow.',
    link: '/faq',
  },
];
</script>

<template>
  <div class="w-full bg-[#F8FAFC] text-[#0F172A]">
    <div class="mx-auto max-w-[1120px] px-4 py-10 sm:px-8 lg:py-14">
      <!-- Section Hero -->
      <section class="grid grid-cols-1 gap-x-10 gap-y-5 pb-14 lg:grid-cols-12">
        <!-- b.png (Gauche ligne 1 — fenêtre terminal exacte 1678x1094 calée sur 100% de la largeur PowerShell) -->
        <div
          class="relative w-full overflow-hidden rounded-none lg:col-span-7 lg:row-start-1"
          style="aspect-ratio: 1678 / 1094"
        >
          <img
            :src="heroTerminalImage"
            alt="Aperçu du terminal OSBORN CLI"
            class="absolute block"
            style="width: 162.1%; max-width: none; height: auto; left: -30.99%; top: -19.93%"
          />
        </div>

        <!-- Bloc PowerShell (Gauche ligne 2) -->
        <div class="w-full lg:col-span-7 lg:row-start-2 lg:self-center">
          <CopyableCommand
            command="npm install -g osborn-cli"
            label="PowerShell"
            class="!my-0"
          />
        </div>

        <!-- Cercle portrait cc.jpeg calé sur la hauteur exacte de b.png (Droite ligne 1) -->
        <div class="mt-4 flex items-center justify-center lg:relative lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:mt-0">
          <div
            class="aspect-square h-60 w-60 overflow-hidden rounded-full border-4 border-[#FFFFFF] bg-[#E5E7EB] shadow-md ring-1 ring-[#E2E8F0] lg:absolute lg:inset-y-0 lg:h-full lg:w-auto lg:max-w-full"
          >
            <img
              :src="authorPhoto"
              alt="MAGLO Komi Osborn"
              class="h-full w-full translate-y-10 scale-[1.32] object-cover object-top"
            />
          </div>
        </div>

        <!-- Présentation auteur (Droite ligne 2) -->
        <div class="text-center lg:col-span-5 lg:col-start-8 lg:row-start-2 lg:self-center">
          <div class="text-xl font-bold tracking-tight text-[#0F172A]">
            MAGLO Komi Osborn
          </div>
          <div class="mt-1 text-sm font-medium text-[#64748B]">
            Créateur d'OSBORN
          </div>
        </div>
      </section>

      <!-- Fonctionnalités principales -->
      <section class="border-t border-[#E2E8F0] py-14">
        <div class="mx-auto mb-10 max-w-2xl text-center">
          <div class="text-xs font-semibold tracking-widest text-[#2563EB] uppercase">
            Fonctionnalités clés
          </div>
          <h2 class="mt-2 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            Tout ce qu'il faut pour vos opérations Git et GitHub au quotidien
          </h2>
          <p class="mt-3 text-sm leading-relaxed text-[#64748B] sm:text-base">
            Développé en TypeScript strict avec des détecteurs modulaires et de vraies intégrations
            Git et Octokit, vérifiées par 108 tests unitaires et d'intégration automatisés.
          </p>
        </div>

        <div class="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          <a
            v-for="item in features"
            :key="item.title"
            :href="withBase(item.link)"
            class="group flex flex-col rounded-none border border-[#E2E8F0] bg-white p-6 no-underline transition hover:border-[#2563EB]/45 hover:shadow-sm"
          >
            <component :is="item.icon" class="mb-4 h-5 w-5 text-[#2563EB]" />
            <h3 class="text-base font-semibold text-[#0F172A] group-hover:text-[#2563EB]">
              {{ item.title }}
            </h3>
            <p class="mt-2 text-sm leading-relaxed text-[#64748B]">
              {{ item.desc }}
            </p>
            <span class="mt-auto inline-flex items-center gap-1 pt-4 text-xs font-semibold text-[#2563EB]">
              {{ item.cta }}
              <ArrowRight class="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </span>
          </a>
        </div>
      </section>

      <!-- Comment ça fonctionne -->
      <section class="border-t border-[#E2E8F0] py-14">
        <div class="mx-auto mb-10 max-w-2xl text-center">
          <div class="text-xs font-semibold tracking-widest text-[#2563EB] uppercase">
            Fonctionnement
          </div>
          <h2 class="mt-2 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            D'un dossier local jusqu'à GitHub en quatre étapes guidées
          </h2>
          <p class="mt-3 text-sm leading-relaxed text-[#64748B] sm:text-base">
            Aucune configuration manuelle de dépôt, aucun token dans une URL et aucune commande Git à l'aveugle.
          </p>
        </div>

        <div class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div
            v-for="step in steps"
            :key="step.num"
            class="flex flex-col rounded-none border border-[#E2E8F0] bg-white p-5"
          >
            <span class="font-mono text-sm font-bold text-[#2563EB]">
              {{ step.num }}
            </span>
            <h3 class="mt-3 text-sm font-bold text-[#0F172A]">{{ step.title }}</h3>
            <p class="mt-1.5 text-xs leading-relaxed text-[#64748B]">{{ step.desc }}</p>
            <div class="mt-auto pt-4">
              <code
                class="hide-scrollbar block overflow-x-auto rounded-none border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 font-mono text-xs font-medium text-[#0F172A]"
              >
                $ {{ step.code }}
              </code>
            </div>
          </div>
        </div>
      </section>

      <!-- Avantages -->
      <section class="border-t border-[#E2E8F0] py-14">
        <div class="mx-auto mb-10 max-w-2xl text-center">
          <div class="text-xs font-semibold tracking-widest text-[#2563EB] uppercase">
            Pourquoi OSBORN ?
          </div>
          <h2 class="mt-2 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            Conçu pour la clarté, la sécurité et la sérénité
          </h2>
        </div>

        <div class="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div
            v-for="adv in advantages"
            :key="adv.title"
            class="flex items-start gap-3.5 rounded-none border border-[#E2E8F0] bg-white p-6"
          >
            <CheckCircle2 class="mt-0.5 h-5 w-5 shrink-0 text-[#16A34A]" />
            <div>
              <h3 class="text-base font-semibold text-[#0F172A]">{{ adv.title }}</h3>
              <p class="mt-1.5 text-sm leading-relaxed text-[#64748B]">{{ adv.desc }}</p>
            </div>
          </div>
        </div>
      </section>

      <!-- Accès rapide à la documentation -->
      <section class="border-t border-[#E2E8F0] py-14">
        <div class="mx-auto mb-10 max-w-2xl text-center">
          <div class="text-xs font-semibold tracking-widest text-[#2563EB] uppercase">
            Accès rapide
          </div>
          <h2 class="mt-2 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            Explorer la documentation
          </h2>
        </div>

        <div class="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          <a
            v-for="doc in quickLinks"
            :key="doc.title"
            :href="withBase(doc.link)"
            class="group flex flex-col rounded-none border border-[#E2E8F0] bg-white p-5 no-underline transition hover:border-[#2563EB]/45 hover:bg-[#EFF6FF]/35"
          >
            <h3 class="text-sm font-bold text-[#0F172A] group-hover:text-[#2563EB]">
              {{ doc.title }}
            </h3>
            <p class="mt-1.5 text-xs leading-relaxed text-[#64748B]">{{ doc.desc }}</p>
            <span class="mt-auto inline-flex items-center gap-1 pt-3 text-xs font-semibold text-[#2563EB]">
              Lire cette rubrique
              <ArrowRight class="h-3.5 w-3.5" />
            </span>
          </a>
        </div>
      </section>
    </div>
  </div>
</template>
