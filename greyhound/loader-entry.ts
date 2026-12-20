interface HostModule {
  mount(container: HTMLElement, descriptor: unknown, options: { frameUrl: string; baseUrl?: string }): { play(): Promise<unknown> };
}

let hostModulePromise: Promise<HostModule> | null = null;

function initGreyhoundExhibits(): void {
  for (const el of document.querySelectorAll<HTMLElement>("[data-greyhound-exhibit]")) {
    const btn = el.querySelector<HTMLButtonElement>("[data-greyhound-activate]");
    if (!btn) continue;
    btn.addEventListener("click", async () => {
      const descriptorUrl = el.dataset.greyhoundDescriptor;
      const frameUrl = el.dataset.greyhoundFrame;
      const hostUrl = el.dataset.greyhoundHost || "./greyhound-host.js";
      if (!descriptorUrl || !frameUrl || btn.disabled) return;
      btn.disabled = true;
      try {
        hostModulePromise ??= import(new URL(hostUrl, location.href).href) as Promise<HostModule>;
        const resolvedDescUrl = new URL(descriptorUrl, location.href).href;
        const resolvedFrameUrl = new URL(frameUrl, location.href).href;
        const [hostMod, descRes] = await Promise.all([
          hostModulePromise,
          fetch(resolvedDescUrl, { credentials: "omit", redirect: "error" }),
        ]);
        if (!descRes.ok) throw new Error();
        await hostMod.mount(el, await descRes.json(), { frameUrl: resolvedFrameUrl, baseUrl: resolvedDescUrl }).play();
      } catch {
        hostModulePromise = null;
        btn.disabled = false;
        btn.textContent = "Retry Exhibit";
      }
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initGreyhoundExhibits, { once: true });
} else {
  initGreyhoundExhibits();
}
