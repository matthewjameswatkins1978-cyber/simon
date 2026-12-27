# POST · Eight-part performance desk

## First minute

1. Click the picture to open Groovebox. Pick B, choose Apply now, then press Start. The Transit pattern replaces the backing loop in the mix. The original loop continues underneath at zero gain.
2. Play A S D F for Kick, Snare, Hat and Bass. J K L and the semicolon key play Zoom, Tint, Tilt and Mirror. Hold Shift to accent. The on-screen pads do the same. Keep focus outside the command box, selectors and sliders for keyboard playing.
3. Choose C for a broken variation. The orange bank is the draft. The mint LIVE label shows the audience pattern. Queue groove launches only the pattern at the selected boundary. Pick D before the boundary to prepare the following change without touching the queue.
4. In Private cue prepare Living Ink on B. Select B only, set Blend to one bar, then return to Groovebox and launch D with **With picture**. The rhythm switches on the same cue that starts the picture blend. D has a 15-step hat and 7-step tilt against a 16-step kick.
5. Select **Live edit** to apply the displayed draft and hear step changes during playback. Turn it off before exploring privately. M is always a live mute. Stop ends sound and releases performance hits.

## Editing

- Eight working banks A–H live in the current session. A starts with your existing track at full level. B–E start with Transit, Broken, Orbit and Half light. F–H are empty. Load draft replaces the selected bank with a starter. Copy live brings the current performance into the selected bank.
- Click a part name to edit it. In Hit, Accent or Double mode, click a step to set that articulation and click it again to remove it. Select inspects a step without changing it. Arrows rotate the active length, including notes and slides.
- On Bass, select a step, choose pitch, optionally slide toward the next step and transpose the pattern by up to one octave. Pitch is relative to A1. A slide glides during the second half of the step. The bass uses a sampled Baby Sound tine voice.
- Last step sets independent lengths from 1–16. Level and Chance apply to the selected part. The probability mask is deterministic and repeats every four lane cycles. Swing delays alternate sixteenths. Track mixes in the existing loop or selected music. Starter grooves B–E set Track to zero.
- Rec captures pad hits into the draft on the nearest swung step. The hits are audible or visible immediately. Apply now or Queue groove publishes the repeating draft. Live edit and Rec are exclusive. Switching banks, leaving the panel or stopping disarms them.
- Undo restores up to 32 prior draft edits. It never rolls back a live take. Apply the restored draft explicitly. Cancel removes a queued take. A regular picture take leaves the groove alone.
- The four image parts normally read their own steps. Select a part and change Motion source to a percussion or bass envelope, a measured band, a detected hit or a continuous wave. The level sets depth. Steps stay intact when another source drives the lane. Muting a sound does not erase its pattern as a modulation source.

## Scope

The pattern bank survives operator reload. The existing show file covers the picture and backing selection only. A full application restart clears groove edits. There is no external MIDI or hardware qualification in this beta.

Baby Sound renders one-shot material at preparation time. Fixed audio outputs read prepared mono loops on the same sample timeline that anchors Baby Connect. A 192-sample ramp blends successive loop buffers. No timer drives the notes. A queued change is admitted by the existing performance console on a render tick and joins the running loop at its current phase. On a slow frame the first attack may be shortened. The current grid is fixed at 120 BPM. Actual DAC timing and display sync require hardware measurement.

## Agent controls

Read observer.discover().groove for part names, settings, modes and limits. Use grooveBank, groovePreset, grooveEdit, grooveCopy and grooveUndo for preparation. Row numbers are zero-based and steps are 1–16. For example, {"row":3,"key":"note","step":5,"value":7} sets the pitch of bass step five. Set its pad to 1 to make it sound. grooveLiveEdit applies a draft edit immediately. grooveHit takes row, note, accent and write. grooveMute takes row and on. grooveNow, grooveTake and sceneTake apply immediately, queue a pattern or queue both. Use the normal revision fences and read receipts after each command.

## Design references

The [TR-8S step workflow](https://static.roland.com/assets/media/pdf/TR-8S_Reference_eng03_W.pdf#page=19), [MC-707 track controls](https://static.roland.com/assets/media/pdf/MC-707_Reference_eng01_W.pdf#page=6) and [TB-303 variation editor](https://static.roland.com/assets/media/pdf/TB-303_Software_Bass_Line_eng03_W.pdf#page=7) informed the interaction. All supplied sounds are generated from the existing instrument models.

## Windows beta evidence · 27 December 2026

The first implementation rebuilt the Web Audio graph during pattern edits. A short browser test reported four timing gaps. Fixed playback ports now swap prepared loop buffers. The packaged Groovebox sequence subsequently reported 1,875 worklet blocks, zero detected gaps and seven missed picture slots. That run included step entry, live bass edits, mute, pattern launch, a paired picture take, operator reload and Stop. The standalone player passed the same interaction checks.

A separate 422-edit stress run reported two timing gaps. Three isolated repeats with 420–422 edits each reported zero audio gaps and zero missed slots during each 3.5-second edit burst. Browser audio continuity is still under investigation. The tests use installed Chrome and a virtual output. They do not measure physical DAC underruns or qualify sustained performance. Agent tests use simulated responders.
