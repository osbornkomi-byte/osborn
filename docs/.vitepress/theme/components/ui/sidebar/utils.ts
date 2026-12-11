import { inject, type ComputedRef, type InjectionKey, type Ref } from 'vue';

export const SIDEBAR_WIDTH = '17rem';
export const SIDEBAR_WIDTH_MOBILE = '18.5rem';
export const SIDEBAR_WIDTH_ICON = '3.75rem';
export const SIDEBAR_KEYBOARD_SHORTCUT = 'b';

export interface SidebarContext {
  state: ComputedRef<'expanded' | 'collapsed'>;
  open: Ref<boolean>;
  setOpen: (value: boolean) => void;
  openMobile: Ref<boolean>;
  setOpenMobile: (value: boolean) => void;
  isMobile: Ref<boolean>;
  toggleSidebar: () => void;
}

export const SidebarContextKey: InjectionKey<SidebarContext> = Symbol('osborn-sidebar-context');

export function useSidebar(): SidebarContext {
  const context = inject(SidebarContextKey);
  if (!context) {
    throw new Error('useSidebar must be used within a SidebarProvider.');
  }
  return context;
}
