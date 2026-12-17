// Host adapter backed by the pinned actual library baseline (3fd3898).
// The session state machine is independent; this adapter supplies real Simon check/plan
// validation and real host-run authority/partial-failure semantics from 3fd3898.
export function createBaselineHost(SUT) {
  const ctx = {
    manifest: SUT.REFERENCE_MANIFEST,
    libraries: SUT.ALL_STD_LIBRARIES ?? [],
  };
  function check(source) {
    const c = SUT.check(source, ctx);
    return {
      status: c.status,
      revision: c.revision,
      diagnostics: (c.diagnostics ?? []).map((d) => ({
        code: d.code,
        severity: d.severity,
        message: d.message,
        line: d.span?.line ?? null,
        col: d.span?.col ?? null,
      })),
      holes: c.holes?.length ?? 0,
    };
  }
  function run(source, event, payload, grants, hostFault) {
    const c = SUT.check(source, ctx);
    if (c.status !== "valid") {
      return { status: "failed", executedCount: 0, totalActions: 0, failedIndex: null, unexecutedCount: 0, rolledBack: false, results: [], violations: [], error: `Program is ${c.status}`, code: "CHECK_FAILED", actions: [] };
    }
    const p = SUT.plan(c, event, payload ?? null, null);
    if (!p.ok) {
      return { status: "failed", executedCount: 0, totalActions: 0, failedIndex: null, unexecutedCount: 0, rolledBack: false, results: [], violations: [], error: p.error.message, code: p.error.code, actions: [] };
    }
    const actions = (p.actions ?? []).map((a) => ({ capability: a.capability, effect: a.effect, args: a.args }));
    const hostGrants = {
      allowedCapabilities: new Set(grants.allowedCapabilities ?? []),
      allowedEffects: grants.allowedEffects ? new Set(grants.allowedEffects) : undefined,
      maxActions: grants.maxActions ?? 1000,
      maxPayloadBytes: grants.maxPayloadBytes ?? 65536,
    };
    let callCounter = 0;
    const executors = {};
    for (const cap of new Set(actions.map((a) => a.capability))) {
      executors[cap] = (args) => {
        const index = callCounter++;
        if (hostFault && Number.isInteger(hostFault.failAtActionIndex) && index === hostFault.failAtActionIndex) {
          throw new Error(typeof hostFault.message === "string" ? hostFault.message : `Host execution failed at action ${index}`);
        }
        return { ok: true, args };
      };
    }
    let outcome;
    try {
      outcome = SUT.run(
        { ok: true, actions: p.actions },
        SUT.REFERENCE_MANIFEST,
        hostGrants,
        executors
      );
    } catch (e) {
      return { status: "failed", executedCount: 0, totalActions: actions.length, failedIndex: null, unexecutedCount: actions.length, rolledBack: false, results: [], violations: [], error: e instanceof Error ? e.message : String(e), code: "HOST_EXCEPTION", actions };
    }
    const status = outcome.status;
    const code =
      status === "denied" ? "AUTHORITY_DENIED" :
      status === "failed" || status === "partial_failure" ? "HOST_EXECUTION_FAILED" :
      status === "invalid_plan" ? "INVALID_PLAN" :
      status === "stale_event" ? "STALE_EVENT" : null;
    return {
      status,
      executedCount: outcome.executedCount,
      totalActions: outcome.totalActions,
      failedIndex: outcome.failedIndex ?? null,
      unexecutedCount: outcome.unexecutedCount,
      rolledBack: outcome.rolledBack,
      results: outcome.results,
      violations: outcome.violations,
      error: outcome.error ?? null,
      code,
      actions,
    };
  }
  return { check, run, ctx };
}

export function baselineProbes(SUT) {
  const ctx = { manifest: SUT.REFERENCE_MANIFEST, libraries: SUT.ALL_STD_LIBRARIES ?? [] };
  const probes = {};
  const src = 'on go() -> list<action> { [ui.text("slot", "hello"), ui.badge("slot", "ok", "ok")] }';
  const c = SUT.check(src, ctx);
  const p = SUT.plan(c, "go", null, null);
  probes.plan = { checkStatus: c.status, planOk: p.ok, actionCount: p.ok ? p.actions.length : null, revision: c.revision };
  // Host run semantics at baseline: success, denied, partial_failure with rolledBack false.
  const runOk = SUT.run(p, SUT.REFERENCE_MANIFEST, {
    allowedCapabilities: new Set(["ui.text", "ui.badge"]), allowedEffects: new Set(["ui"]), maxActions: 10, maxPayloadBytes: 4096,
  }, { "ui.text": (args) => ({ ok: true, args }), "ui.badge": (args) => ({ ok: true, args }) });
  probes.runOk = { status: runOk.status, executedCount: runOk.executedCount, rolledBack: runOk.rolledBack };
  const runDenied = SUT.run(p, SUT.REFERENCE_MANIFEST, {
    allowedCapabilities: new Set(["ui.text"]), allowedEffects: new Set(["ui"]), maxActions: 10, maxPayloadBytes: 4096,
  }, { "ui.text": (args) => ({ ok: true, args }), "ui.badge": (args) => ({ ok: true, args }) });
  probes.runDenied = { status: runDenied.status, executedCount: runDenied.executedCount, violations: runDenied.violations, rolledBack: runDenied.rolledBack };
  const runPartial = SUT.run(p, SUT.REFERENCE_MANIFEST, {
    allowedCapabilities: new Set(["ui.text", "ui.badge"]), allowedEffects: new Set(["ui"]), maxActions: 10, maxPayloadBytes: 4096,
  }, {
    "ui.text": (args) => ({ ok: true, args }),
    "ui.badge": () => { throw new Error("simulated host failure"); },
  });
  probes.runPartial = { status: runPartial.status, executedCount: runPartial.executedCount, failedIndex: runPartial.failedIndex, unexecutedCount: runPartial.unexecutedCount, rolledBack: runPartial.rolledBack, error: runPartial.error };
  // Baseline library API probe: discovery availability must not mutate host grants.
  try {
    const eco = SUT.createDefaultEcosystem();
    const grants = { allowedCapabilities: new Set(["ui.text"]), allowedEffects: new Set(["ui"]) };
    const before = { caps: [...grants.allowedCapabilities], effects: [...grants.allowedEffects] };
    const index = SUT.createLibraryIndex(eco, { manifest: SUT.REFERENCE_MANIFEST, grants });
    const restricted = index.searchSymbols({ text: "turtle.turn", limit: 5 }).map((h) => ({ symbolId: h.entry.symbolId, availability: h.availability }));
    const permitted = index.searchSymbols({ text: "ui.text", limit: 5 }).map((h) => ({ symbolId: h.entry.symbolId, availability: h.availability }));
    const after = { caps: [...grants.allowedCapabilities], effects: [...grants.allowedEffects] };
    const validation = SUT.validateLibraryEcosystem(eco, { pureLibraries: SUT.ALL_STD_LIBRARIES ?? [], manifests: [{ moduleId: "host.reference", manifest: SUT.REFERENCE_MANIFEST }] });
    probes.library = {
      moduleCount: index.listModules().length,
      restrictedSearch: restricted.slice(0, 3),
      permittedSearch: permitted.slice(0, 3),
      grantsUnchanged: JSON.stringify(before) === JSON.stringify(after),
      validationOk: validation.ok,
      validationModules: validation.modulesChecked,
      validationSymbols: validation.symbolsChecked,
      validationIssues: validation.issues.length,
    };
  } catch (e) {
    probes.library = { error: e instanceof Error ? e.message : String(e) };
  }
  // Baseline has no REPL/session export: explicitly record absence rather than claiming SUT passes.
  probes.replApi = {
    createSession: typeof SUT.createSession,
    createRepl: typeof SUT.createRepl,
    transactionalSession: typeof SUT.TransactionalSession,
    hasReplSymbols: Object.keys(SUT).filter((k) => /repl|session|transactional/i.test(k)),
  };
  return probes;
}
