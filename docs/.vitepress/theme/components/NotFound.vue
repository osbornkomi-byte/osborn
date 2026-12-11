<script setup lang="ts">
import { withBase } from 'vitepress';
import { ArrowLeft, BookOpen, Terminal } from 'lucide-vue-next';
</script>

<template>
  <div class="mx-auto max-w-xl px-4 py-20 text-center">
    <div class="rounded-none border border-[#E2E8F0] bg-white p-10 shadow-xs">
      <img
        :src="withBase('/logo.svg')"
        alt="Logo OSBORN"
        width="56"
        height="56"
        class="mx-auto h-14 w-14 rounded-none"
      />
      <div class="mt-5 text-5xl font-extrabold tracking-tight text-[#2563EB]">404</div>
      <h1 class="mt-3 text-xl font-bold text-[#0F172A]">Page introuvable</h1>
      <p class="mt-2 text-sm leading-relaxed text-[#64748B]">
        La page de documentation demandée n'existe pas ou a été déplacée. Utilisez la barre latérale
        pour accéder aux rubriques principales d'OSBORN.
      </p>
      <div class="mt-6 flex flex-wrap items-center justify-center gap-2.5">
        <a
          :href="withBase('/')"
          class="inline-flex items-center gap-1.5 rounded-none bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white no-underline transition hover:bg-[#1D4ED8]"
        >
          <ArrowLeft class="h-4 w-4" />
          Retour à l'accueil
        </a>
        <a
          :href="withBase('/guide/introduction')"
          class="inline-flex items-center gap-1.5 rounded-none border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] no-underline transition hover:bg-[#F8FAFC]"
        >
          <BookOpen class="h-4 w-4 text-[#64748B]" />
          Bien démarrer
        </a>
        <a
          :href="withBase('/commands/')"
          class="inline-flex items-center gap-1.5 rounded-none border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] no-underline transition hover:bg-[#F8FAFC]"
        >
          <Terminal class="h-4 w-4 text-[#64748B]" />
          Référence des commandes
        </a>
      </div>
    </div>
  </div>
</template>
