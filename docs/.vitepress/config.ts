import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitepress';

const GITHUB_URL = 'https://github.com/osbornkomi-byte/osborn';
const NPM_URL = 'https://www.npmjs.com/package/osborn-cli';
const BASE_PATH = '/osborn/';

export default defineConfig({
  base: BASE_PATH,
  lang: 'fr-FR',
  title: 'OSBORN',
  titleTemplate: ':title — Documentation OSBORN',
  description:
    'Assistant CLI interactif pour simplifier Git et GitHub : analyse automatique de projet, authentification GitHub OAuth Device Flow intégrée, détection de secrets, publication, mise à jour et gestion des branches.',
  cleanUrls: true,
  lastUpdated: true,

  // Mode clair exclusif
  appearance: false,

  vite: {
    plugins: [tailwindcss()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./theme', import.meta.url)),
      },
    },
  },

  head: [
    ['link', { rel: 'icon', type: 'image/png', href: `${BASE_PATH}d.png` }],
    ['link', { rel: 'apple-touch-icon', href: `${BASE_PATH}d.png` }],
    ['meta', { name: 'theme-color', content: '#2563EB' }],
    ['meta', { name: 'author', content: 'MAGLO Komi Osborn' }],
    [
      'meta',
      {
        name: 'keywords',
        content:
          'osborn, osborn-cli, git, github, cli, interactif, oauth, device flow, typescript, nodejs',
      },
    ],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:locale', content: 'fr_FR' }],
    ['meta', { property: 'og:title', content: 'OSBORN — Votre assistant Git et GitHub' }],
    [
      'meta',
      {
        property: 'og:description',
        content:
          'Publiez, mettez à jour et gérez vos projets Git et GitHub en toute confiance grâce à une interface CLI guidée.',
      },
    ],
    ['meta', { property: 'og:url', content: 'https://osbornkomi-byte.github.io/osborn/' }],
    ['meta', { name: 'twitter:card', content: 'summary' }],
    ['meta', { name: 'twitter:title', content: 'OSBORN — Votre assistant Git et GitHub' }],
    [
      'meta',
      {
        name: 'twitter:description',
        content:
          'Assistant CLI interactif pour Git et GitHub : analyse de projet, protection contre les secrets, OAuth Device Flow intégré, publication, mises à jour et gestion des branches.',
      },
    ],
  ],

  markdown: {
    // Coloration syntaxique claire assortie au fond blanc des blocs de code
    theme: 'github-light',
  },

  themeConfig: {
    logo: { src: '/logo.svg', alt: 'Logo OSBORN' },
    siteTitle: 'OSBORN',

    search: {
      provider: 'local',
      options: {
        detailedView: true,
        translations: {
          button: {
            buttonText: 'Rechercher',
            buttonAriaLabel: 'Rechercher dans la documentation OSBORN',
          },
          modal: {
            displayDetails: 'Afficher les détails',
            resetButtonTitle: 'Effacer la recherche',
            backButtonTitle: 'Fermer la recherche',
            noResultsText: 'Aucun résultat trouvé pour',
            footer: {
              selectText: 'sélectionner',
              selectKeyAriaLabel: 'Entrée',
              navigateText: 'naviguer',
              navigateUpKeyAriaLabel: 'Flèche haut',
              navigateDownKeyAriaLabel: 'Flèche bas',
              closeText: 'fermer',
              closeKeyAriaLabel: 'Échap',
            },
          },
        },
      },
    },

    outline: {
      level: [2, 3],
      label: 'Sur cette page',
    },

    docFooter: {
      prev: 'Précédent',
      next: 'Suivant',
    },

    lastUpdated: {
      text: 'Mis à jour le',
    },

    returnToTopLabel: 'Retour en haut',
    sidebarMenuLabel: 'Menu',

    editLink: {
      pattern: `${GITHUB_URL}/edit/main/docs/:path`,
      text: 'Modifier cette page sur GitHub',
    },

    socialLinks: [
      { icon: 'github', link: GITHUB_URL, ariaLabel: 'OSBORN sur GitHub' },
      {
        icon: {
          svg: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M1.763 0C.786 0 0 .786 0 1.763v20.474C0 23.214.786 24 1.763 24h20.474c.977 0 1.763-.786 1.763-1.763V1.763C24 .786 23.214 0 22.237 0zM5.13 5.323h13.837v13.837h-3.46V8.782h-3.46v10.378H5.13z"/></svg>',
        },
        link: NPM_URL,
        ariaLabel: 'osborn-cli sur npm',
      },
    ],
  },
});
