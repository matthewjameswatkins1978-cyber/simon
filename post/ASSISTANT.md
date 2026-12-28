# POST operator assistant

## Performance control in Beta 13

Discover the permitted commands and read `performance` and `tape` before acting. Preview can inspect them. Full control can shape a path with `gestureShape`, queue `gesturePlay`, select `scoreSection`, set `scoreLoop`, copy a range with `scoreHarvest`, queue `scorePlay`, change `tapeLevel` and request an occupied `tapeLaunch`. Use `performanceStop` to release automation and finish a take without stopping transport. An applied launch confirms the queue. Read playing state and the clock again to verify execution.

For example, select section 1, copy it to an empty path with mix and beat push assigned, then launch that path on request. Refresh revisions between calls. The operator chooses devices, confirms assignments, draws paths, initiates recording and handles performance files. The adapter sees path summaries and control values. Raw gesture points, controller device IDs and the full Score event list stay local.


The Windows and development hosts include the adapter entry point. Import
`connectAssistant` from jam.mjs in trusted host code in the runtime page.
The standalone bundle offers local commands. No cloud credentials or
remote control endpoint ship with either build.

```js
const disconnect = connectAssistant('Test adapter', async ({text, signal, tools}) => {
  if (text !== 'show B in preview') return 'Unknown request'
  if (!tools.discover().allowed.includes('preview')) return 'Preview unavailable'
  const {rev, workRevision} = tools.read()
  const result = await tools.run({version:1, action:'preview', value:1,
    expectedRevision:rev, expectedWorkRevision:workRevision})
  return result.result === 'applied' ? 'Preview now shows B' : result.detail
})
```

A provider must bind responses to the submitted instruction, propagate the
abort signal, await each action and check receipts. Refresh both revisions
after changes. On conflict, reassess the instruction against the current
desk. Do not replay a live command blindly. SIMON accepts terminal source
as a string with action "simon". Use its result in a subsequent desk action.
The host supplies any File objects from operator-selected media. Browser
activation rules can still prevent audio start or a new output window.

Full control grants the registered operator commands and SIMON authoring.
Preview only restricts the tool list and terminal to private work and pure
queries. This is an adapter contract for trusted code, not a JavaScript
sandbox. Never execute model-generated JavaScript or expose host credentials,
the raw operator port or arbitrary paths to the model.

One request at a time, 32 actions, 60 seconds. Under load, POST defers
new agent work. Stop, Mute and Blackout remain available on the desk.
Completion, cancellation, access change or disconnect closes the instruction.
Committed actions and queued cues persist until explicitly changed. Use
Cancel cue to remove a pending take. Operator reload drops the adapter.
Windows dictation supplies text in the same input as typing. No microphone
access is requested by POST.

Run assistant.test.cjs with the Windows executable or offline HTML as
argument. The host test installs a simulated responder and exercises
revision conflict, private access, live commit and late action rejection.

## Windows online planner

Windows enables Ask Luna when a key is configured. Disconnect restores local shortcuts. The native process reads
OPENAI_API_KEY at launch and removes it from the process environment
before starting a browser. Only the loopback host can request a plan.
The fixed upstream is OpenAI Chat Completions with gpt-6-luna and
store=false. Submitted words, technique catalog, asset IDs, settings and
current desk state leave the machine. No continuous telemetry is sent.
The endpoint accepts same-origin JSON POST with X-POST-Operator set to 1.
This browser check does not authenticate other local processes. Run only
on a trusted machine.

A plan has up to 16 actions. Missing File inputs are excluded from discovery.
Values are parsed and validated locally before any execution. A later
runtime refusal stops the sequence without rollback. Authority and
cancellation still apply at each step. The model does not receive a
second turn to handle a refusal or a SIMON result. There is no cloud
conversation history. The voice ending option acts on text input events,
including typing and paste. It defaults off and resets on panel close.

Test using node post/planner.test.cjs with the path to POST.exe. The
--test-host --simulate variant cannot use an API key and returns a fixed
plan. Plain --test-host disables upstream access. Additional deterministic
tests are plan-validation.test.mjs and assistant-pressure.test.mjs.
