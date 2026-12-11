export interface NavItem {
  readonly title: string;
  readonly href: string;
  readonly icon: string;
}

export interface NavGroup {
  readonly label: string;
  readonly items: readonly NavItem[];
}

export const DOCS_VERSION = '0.1.1';
export const GITHUB_REPO_URL = 'https://github.com/osbornkomi-byte/osborn';
export const NPM_PACKAGE_URL = 'https://www.npmjs.com/package/osborn-cli';

export const SIDEBAR_NAVIGATION: readonly NavGroup[] = [
  {
    label: 'Général',
    items: [{ title: 'Accueil', href: '/', icon: 'House' }],
  },
  {
    label: 'Bien démarrer',
    items: [
      { title: 'Introduction', href: '/guide/introduction', icon: 'BookOpen' },
      { title: 'Prérequis', href: '/guide/prerequisites', icon: 'CheckCircle2' },
      { title: 'Installation', href: '/guide/installation', icon: 'Download' },
      { title: 'Démarrage rapide', href: '/guide/quick-start', icon: 'Zap' },
      { title: 'Authentification GitHub', href: '/guide/authentication', icon: 'KeyRound' },
    ],
  },
  {
    label: 'Fonctionnalités',
    items: [
      { title: 'Analyse de projet', href: '/features/project-analysis', icon: 'SearchCode' },
      { title: 'Première publication', href: '/features/github-publication', icon: 'Rocket' },
      { title: 'Mise à jour de dépôt', href: '/features/repository-update', icon: 'RefreshCw' },
      { title: 'Gestion des branches', href: '/features/branch-management', icon: 'GitBranch' },
    ],
  },
  {
    label: 'Référence CLI',
    items: [
      { title: 'Référence des commandes', href: '/commands/', icon: 'Terminal' },
      { title: 'osborn analyze', href: '/commands/analysis', icon: 'FileSearch' },
      { title: 'osborn auth', href: '/commands/authentication', icon: 'UserCheck' },
      { title: 'osborn publish & update', href: '/commands/publication', icon: 'UploadCloud' },
      { title: 'osborn branches', href: '/commands/branches', icon: 'GitFork' },
    ],
  },
  {
    label: 'Sécurité & Développement',
    items: [
      { title: 'Sécurité', href: '/security/', icon: 'ShieldCheck' },
      { title: 'Architecture', href: '/development/architecture', icon: 'Layers' },
      { title: 'Contribuer', href: '/development/contributing', icon: 'GitPullRequest' },
      { title: 'FAQ et dépannage', href: '/faq', icon: 'HelpCircle' },
    ],
  },
];

export const FLAT_DOC_PAGES: readonly NavItem[] = SIDEBAR_NAVIGATION.flatMap((group) =>
  group.items.filter((item) => item.href !== '/'),
);

export function normalizeDocPath(rawPath: string, base = '/osborn/'): string {
  let path = rawPath.split('#')[0]?.split('?')[0] ?? '/';
  if (base !== '/' && path.startsWith(base)) {
    path = '/' + path.slice(base.length);
  }
  path = path.replace(/index\.html$/, '').replace(/\.html$/, '');
  if (!path.startsWith('/')) {
    path = '/' + path;
  }
  if (path.length > 1 && path.endsWith('/')) {
    path = path.slice(0, -1);
  }
  return path || '/';
}
