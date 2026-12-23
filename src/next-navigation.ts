export function useRouter() {
  return {
    refresh() {
      window.dispatchEvent(new Event('mgt:refresh'));
    },
    push(href: string) {
      window.dispatchEvent(
        new CustomEvent('mgt:navigate', { detail: { href, scroll: true } }),
      );
    },
    replace(href: string) {
      window.dispatchEvent(
        new CustomEvent('mgt:navigate', { detail: { href, replace: true, scroll: true } }),
      );
    },
    back() {
      window.history.back();
    },
  };
}
