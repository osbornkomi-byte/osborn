<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';
import { Content, useData, useRoute, withBase } from 'vitepress';
import { ChevronLeft, ChevronRight, ExternalLink, Pencil } from 'lucide-vue-next';
import AppSidebar from './components/AppSidebar.vue';
import NotFound from './components/NotFound.vue';
import { SidebarInset, SidebarProvider, SidebarTrigger } from './components/ui/sidebar';
import {
  FLAT_DOC_PAGES,
  GITHUB_REPO_URL,
  NPM_PACKAGE_URL,
  normalizeDocPath,
} from './navigation';

interface TocHeading {
  id: string;
  text: string;
  level: number;
}

const route = useRoute();
const { page, frontmatter, site } = useData();

const headings = ref<TocHeading[]>([]);
const activeHeadingId = ref('');

const isHomePage = computed(() => frontmatter.value.layout === 'page');

const currentNormalizedPath = computed(() => normalizeDocPath(route.path, site.value.base));

const currentPageIndex = computed(() =>
  FLAT_DOC_PAGES.findIndex(
    (item) => normalizeDocPath(item.href, site.value.base) === currentNormalizedPath.value,
  ),
);

const prevPage = computed(() =>
  currentPageIndex.value > 0 ? FLAT_DOC_PAGES[currentPageIndex.value - 1] : undefined,
);

const nextPage = computed(() =>
  currentPageIndex.value >= 0 && currentPageIndex.value < FLAT_DOC_PAGES.length - 1
    ? FLAT_DOC_PAGES[currentPageIndex.value + 1]
    : undefined,
);

const editOnGitHubUrl = computed(() => {
  const rel = page.value.relativePath;
  return rel ? `${GITHUB_REPO_URL}/edit/main/docs/${rel}` : `${GITHUB_REPO_URL}`;
});

function collectHeadings() {
  if (typeof document === 'undefined' || isHomePage.value || page.value.isNotFound) {
    headings.value = [];
    return;
  }

  const nodes = document.querySelectorAll('.osborn-doc h2[id], .osborn-doc h3[id]');
  const list: TocHeading[] = [];
  nodes.forEach((node) => {
    const id = node.getAttribute('id');
    if (!id) return;
    const rawText = (node.textContent ?? '').replace(/#$/, '').trim();
    if (!rawText) return;
    list.push({
      id,
      text: rawText,
      level: node.tagName === 'H3' ? 3 : 2,
    });
  });

  headings.value = list;
  activeHeadingId.value = list[0]?.id ?? '';
}

function handleScroll() {
  if (typeof window === 'undefined' || headings.value.length === 0) return;
  const scrollPosition = window.scrollY + 120;
  let current = headings.value[0]?.id ?? '';
  for (const heading of headings.value) {
    const el = document.getElementById(heading.id);
    if (el && el.offsetTop <= scrollPosition) {
      current = heading.id;
    }
  }
  activeHeadingId.value = current;
}

watch(
  () => route.path,
  async () => {
    await nextTick();
    collectHeadings();
  },
);

onMounted(async () => {
  await nextTick();
  collectHeadings();
  window.addEventListener('scroll', handleScroll, { passive: true });
});

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('scroll', handleScroll);
  }
});
</script>

<template>
  <SidebarProvider storage-key="osborn-sidebar">
    <AppSidebar />

    <SidebarInset>
      <!-- Top Header (Light Mode Only — No Theme Switcher) -->
      <header
        class="sticky top-0 z-30 flex h-15 items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white/95 px-4 backdrop-blur sm:px-6"
      >
        <div class="flex min-w-0 items-center gap-3">
          <SidebarTrigger />
          <div class="h-5 w-px bg-[#E2E8F0]" aria-hidden="true" />
          <a
            :href="withBase('/')"
            class="flex min-w-0 items-center gap-2 text-sm font-semibold text-[#0F172A] no-underline"
          >
            <span class="truncate">Documentation OSBORN</span>
          </a>
          <span
            v-if="!isHomePage && !page.isNotFound && page.title"
            class="hidden items-center gap-2 text-sm text-[#64748B] md:inline-flex"
          >
            <span aria-hidden="true">/</span>
            <span class="max-w-[220px] truncate font-medium text-[#334155]">{{ page.title }}</span>
          </span>
        </div>

        <div class="flex items-center gap-2.5 sm:gap-3">
          <a
            :href="GITHUB_REPO_URL"
            target="_blank"
            rel="noreferrer"
            class="inline-flex items-center gap-1.5 rounded-none border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#334155] no-underline transition hover:border-slate-300 hover:bg-[#F8FAFC] hover:text-[#0F172A]"
          >
            <span>GitHub</span>
            <ExternalLink class="h-3.5 w-3.5 text-[#64748B]" />
          </a>
        </div>
      </header>

      <!-- Main Content -->
      <main class="min-w-0 flex-1">
        <NotFound v-if="page.isNotFound" />

        <div v-else-if="isHomePage" class="w-full">
          <Content />
        </div>

        <div
          v-else
          class="mx-auto flex w-full max-w-[1160px] gap-10 px-4 py-8 sm:px-8 lg:px-10 lg:py-10"
        >
          <!-- Primary Reading Column -->
          <article class="min-w-0 flex-1 max-w-[780px]">
            <Content class="vp-doc osborn-doc" />

            <!-- Edit & Prev/Next Footer -->
            <div class="mt-12 border-t border-[#E2E8F0] pt-6">
              <div class="mb-6 flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B]">
                <a
                  :href="editOnGitHubUrl"
                  target="_blank"
                  rel="noreferrer"
                  class="inline-flex items-center gap-1.5 font-medium text-[#2563EB] no-underline hover:underline"
                >
                  <Pencil class="h-3.5 w-3.5" />
                  <span>Modifier cette page sur GitHub</span>
                </a>
              </div>

              <nav
                v-if="prevPage || nextPage"
                aria-label="Pagination"
                class="grid grid-cols-1 gap-3 sm:grid-cols-2"
              >
                <a
                  v-if="prevPage"
                  :href="withBase(prevPage.href)"
                  class="group flex flex-col rounded-none border border-[#E2E8F0] bg-white px-4 py-3.5 text-left no-underline transition hover:border-[#2563EB]/45 hover:bg-[#EFF6FF]/40"
                >
                  <span class="inline-flex items-center gap-1 text-xs font-medium text-[#64748B]">
                    <ChevronLeft class="h-3.5 w-3.5" />
                    Précédent
                  </span>
                  <span class="mt-1 text-sm font-semibold text-[#0F172A] group-hover:text-[#2563EB]">
                    {{ prevPage.title }}
                  </span>
                </a>
                <div v-else class="hidden sm:block" />

                <a
                  v-if="nextPage"
                  :href="withBase(nextPage.href)"
                  class="group flex flex-col items-end rounded-none border border-[#E2E8F0] bg-white px-4 py-3.5 text-right no-underline transition hover:border-[#2563EB]/45 hover:bg-[#EFF6FF]/40"
                >
                  <span class="inline-flex items-center gap-1 text-xs font-medium text-[#64748B]">
                    Suivant
                    <ChevronRight class="h-3.5 w-3.5" />
                  </span>
                  <span class="mt-1 text-sm font-semibold text-[#0F172A] group-hover:text-[#2563EB]">
                    {{ nextPage.title }}
                  </span>
                </a>
              </nav>
            </div>
          </article>

          <!-- Sticky Table of Contents (Right Aside) -->
          <aside
            v-if="headings.length > 0"
            aria-label="Sur cette page"
            class="hidden w-56 shrink-0 xl:block"
          >
            <div class="hide-scrollbar sticky top-22 max-h-[calc(100vh-6.5rem)] overflow-y-auto border-l border-[#E2E8F0] pl-4">
              <div class="mb-3 text-xs font-semibold tracking-wider text-[#0F172A] uppercase">
                Sur cette page
              </div>
              <ul class="m-0 list-none space-y-2 p-0 text-[13px]">
                <li
                  v-for="heading in headings"
                  :key="heading.id"
                  :class="heading.level === 3 ? 'pl-3' : ''"
                >
                  <a
                    :href="`#${heading.id}`"
                    class="block leading-snug no-underline transition-colors"
                    :class="
                      activeHeadingId === heading.id
                        ? 'font-semibold text-[#2563EB]'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    "
                  >
                    {{ heading.text }}
                  </a>
                </li>
              </ul>
            </div>
          </aside>
        </div>
      </main>

      <!-- Clean Light Footer -->
      <footer class="border-t border-[#E2E8F0] bg-white px-6 py-6 text-center text-xs text-[#64748B]">
        <div class="mx-auto flex max-w-[1160px] flex-col items-center justify-between gap-3 sm:flex-row">
          <div>
            Distribué sous
            <a
              :href="`${GITHUB_REPO_URL}/blob/main/LICENSE`"
              target="_blank"
              rel="noreferrer"
              class="font-medium text-[#0F172A] no-underline hover:text-[#2563EB]"
            >
              licence MIT
            </a>
            · Copyright © 2026 Contributeurs OSBORN
          </div>
          <div class="flex items-center gap-4">
            <a
              :href="GITHUB_REPO_URL"
              target="_blank"
              rel="noreferrer"
              class="text-[#64748B] no-underline hover:text-[#2563EB]"
            >
              GitHub
            </a>
            <a
              :href="NPM_PACKAGE_URL"
              target="_blank"
              rel="noreferrer"
              class="text-[#64748B] no-underline hover:text-[#2563EB]"
            >
              npm
            </a>
            <a
              :href="`${GITHUB_REPO_URL}/issues`"
              target="_blank"
              rel="noreferrer"
              class="text-[#64748B] no-underline hover:text-[#2563EB]"
            >
              Signaler un problème
            </a>
          </div>
        </div>
      </footer>
    </SidebarInset>
  </SidebarProvider>
</template>
