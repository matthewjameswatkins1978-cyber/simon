interface HostModule {
  mount(container: HTMLElement, descriptor: unknown, options: { frameUrl: string; baseUrl?: string }): { play(): Promise<unknown> };
}

let hostModulePromise: Promise<HostModule> | null = null;

function initGreyhoundExhibits(): void {
  const nodes = document.querySelectorAll<HTMLElement>("[data-greyhound-exhibit]");
  for (const el of nodes) {
    const btn = el.querySelector<HTMLElement>("[data-greyhound-activate]");
    if (!btn) continue;
    btn.addEventListener("click", async () => {
      const descriptorUrl = el.dataset.greyhoundDescriptor;
      const frameUrl = el.dataset.greyhoundFrame;
      const hostUrl = el.dataset.greyhoundHost || "./greyhound-host.js";
      if (!descriptorUrl || !frameUrl) return;
      btn.setAttribute("disabled", "true");
      try {
        hostModulePromise ??= import(hostUrl) as Promise<HostModule>;
        const resolvedDescUrl = new URL(descriptorUrl, window.location.href).href;
        const resolvedFrameUrl = new URL(frameUrl, window.location.href).href;
        const [hostMod, descRes] = await Promise.all([
          hostModulePromise,
          fetch(resolvedDescUrl, { credentials: "omit", redirect: "error" }),
        ]);
        if (!descRes.ok) throw new Error(`HTTP ${descRes.status}`);
        const descriptor = await descRes.json();
        const handle = hostMod.mount(el, descriptor, { frameUrl: resolvedFrameUrl, baseUrl: resolvedDescUrl });
        await handle.play();
      } catch {
        btn.removeAttribute("disabled");
      }
    }, { once: true });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initGreyhoundExhibits, { once: true });
} else {
  initGreyhoundExhibits();
}
