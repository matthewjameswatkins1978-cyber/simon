# POST Studio · Beta 28

## Score cues

In Score, choose a pattern A through H, the live shift in semitones, a free sequencer and direction, and a Film A trigger division. Apply cue plays the chosen bank with these settings. The bank in the editor stays selected and its notes remain unchanged. Film A needs a trigger source for the division to affect pictures.

Record captures these changes alongside scene recalls and movements. Replay reads each bank as it exists when played. The four timeline rows show pattern and pitch shift, scenes, pads and continuous movements. The red line follows recording, the white line follows playback and vertical gold lines mark sections. Stop moves releases the automation while playback continues.

## Tracker and Seven / Sixteen

Select Tracker to edit Seq A–D vertically. The horizontal pads show the same four patterns. Move with arrows, enter 0 for rest, 1 for hit, 2 for accent or 3 for double. Entry advances one row. R cycles the pass rule. Copy row and Paste change all four lanes together. Undo link restores the previous row. The cursor stays independent of the four playback markers.

For a working example, stop playback, open Library, choose Seven / Sixteen and load it. Start playback and switch to Tracker. Seq A drives the kick on every hit, bass on every second hit and zoom on accents. The seven-step pitch lane moves against the 16-step rhythm. In Vision, Film A advances one slice per four successful hits. Choose every hit, second, fourth or eighth for trigger sources. Doubles count once. Chords and live keys retain direct note control.

## Performance controls

Choose ☆ to open a personal panel in the current workspace. Add up to 16 controls using + Link or Shift-click a supported slider or dial. You can also hold Shift and drag a control onto the panel or ☆. Choose from the mixer, sends, Juice, macros, bass, colour wash and beat response. Drag a control name or press Alt + Left or Right on it to reorder. Removing a link leaves the current setting alone.

The panel shares values with the original controls. A layout lock keeps the list fixed while leaving the sliders playable. View ↓ includes links in the workspace file. A missing control shows its ID in amber and stays disabled until restored or removed.

## Desk controls

Double-click a panel title or press Enter on its header to focus it. Program stays alongside when visible. Escape returns to the layout. Drag an edge or corner to resize. Snap shows alignment lines and Alt bypasses snapping. In Rack, drag a header onto another panel or use arrow keys to reorder unlocked panels. Shift + arrows resizes. Each workspace remembers its layout mode. Ctrl + K searches names, numbers and states such as Hidden.

In Windows, open Output and press Ctrl + Shift + P to send the program window full screen to the next monitor. F11 toggles the current window. If a display disappears, POST checks that the title bar of each restored window is reachable.

## Panel tabs

Choose the number and + on a panel header, type a panel name, then press Enter. Pick a tab to switch editors. The instruments, connections and held notes stay in the running set. Move, resize, collapse or lock the stack as one box. Split returns an editor to its previous position. Hiding removes that tab. Undo view restores it. A grouped panel needs to leave its movement group before stacking.

## Ask Luna

On Windows, a configured OPENAI_API_KEY makes Ask Luna available at launch. Nothing goes to the API until you submit. Use Run for changes or choose Preview only to restrict edits. Try “Give the bass 20% of the delay send and leave everything else alone”. Use Win+H for dictation. Disconnect returns to local shortcuts.

**Debug** reads the desk without permission to run actions. Type a symptom or leave the field blank for a check. Questions starting with “Why” also enter this mode. POST shows local findings alongside Luna’s interpretation. It samples channel, FX and output peaks once a second for the last ten samples and keeps the last five operator refusals. Short transients between readings can be missed. Neither a meter nor a selected MIDI device proves a physical connection. Under load or offline, Debug still gives local checks.

The desktop host embeds AGENT.md at build time and supplies it on every model request. Requests are independent. The session cost display estimates USD using a conservative input rate, reserves one cent for each request with missing usage data and stops accepting requests when the next reservation would exceed $0.50. Restarting resets this local limit. Your API account controls actual billing and credit eligibility.


[CLAP hosting roadmap](https://github.com/matthewjameswatkins1978-cyber/simon/blob/post/resonator-integrated/post/CLAP.md) · planned for Windows

## Colour + Beat

Press Start, open Colour + Beat and choose Dusk. Drag A to tint the shadows and B to tint the highlights. Click the A or B label to choose which point moves when you click empty space. Drag inwards for less chroma. Rotate pair or hold Shift to preserve the angle between the colours. Swap reverses the mapping. The small pictures compare the source and the final output. The grade covers the whole program including tape playback. Tapes capture the original picture before this final treatment. Freeze holds the finished frame and blackout remains black.

For more emphasis, try Stomp. Each second beat accents the sound, zooms the picture and brings up more colour. Breathe ducks the mix instead. Punch follows each beat and Drift spans a bar. You can also follow kick transients or detected onsets in the audio. Sound at zero leaves the audio alone. Zoom and Wash hit independently control the picture. Hold sets the full-strength portion, then Release returns gradually. Amber shows one programmed hit over a four-beat scale. Green traces recent activity. Ink ×½ slows the generated imagery in the studio without changing transport tempo. Both processing sections start neutral and have independent bypass buttons.

Store then I–IV writes the current routing, palette and beat settings together. Choose a fade time before recalling a scene. Colour follows the shortest arc and continuous levels glide. Turn a control during the glide to take over. Use MIDI Learn, gesture paths or Score for the two hues and chromas, wash, hit depths, hold and release. Keep the relevant section enabled when replaying automation.

## Evolving patterns and video chords

In Sound, choose Seq A and a direction. Rotate advances the pattern one step per pass in a repeating four-pass phrase. Alternate plays forward and backward on successive passes. Choose a hit and rule, then click a step to paint them together. Try a 4th only double at the end. The playhead follows the chosen direction. Steps excluded on this pass dim. A step rule travels with its note. Sound and picture links use the same phrase.

In Vision, route Film A to Keys live or Chords and mix towards A. C4 starts slice 1. Hold a chord to layer up to eight slices. Loud notes contribute more image and recorded gates keep slices active for their written duration. The underlying movie continues at its own position.

## Keyboard routing

The Windows app opens the Arturia KeyStep automatically if present. Otherwise it selects a single connected input or lets you choose one from the footer. In the browser click MIDI and grant permission. The MIDI off button disconnects the controller.

Click ♫ MIDI on an instrument, select a destination in the footer or click its name in Mixer / FX. One module receives keyboard notes at a time. Keys is the default. The input stays selected when you move between workspaces. Changing instruments releases held notes. Press Test ♪ to audition the selected sound without starting the sequencer. The footer shows incoming note names. A muted strip, another channel in solo or a muted master can block playback.

Keys and Layers A/B play chords. Keys uses a tine piano when the pattern voice is Sampler. Load a sample before choosing Sampler. Selecting Resonator enables it. Bass uses last-note priority and folds notes into its range. For melodic bass recording start the transport and arm Record in Bass. Drum notes 36, 38, 42, 39, 46 and 45 play kick, snare, hat, clap, open hat and tom respectively. Other notes cycle through the six pads.

## POST Juice

Open Mixer / FX. The master compressor sits below Program. All eight channels and the three shared returns pass through tape playback, then Juice, then the master fader. The tape captures the mix before Juice, so playing a recording through it again avoids printing the master effect twice.

Silk uses a 22 ms attack with gentle compression. Punch lets the initial hit through with a 34 ms attack and recovers faster. Heat grabs peaks in 7 ms and gives Drive a wider range. Glue lowers the threshold and increases compression together. Drive adds soft saturation. Bass relief sets the detector high-pass from 0 to 200 Hz, leaving the audio path full range. Blend mixes the original and processed signals. Bypass restores dry playback with a short ramp. The amber trace measures compression after blending. Peak is the processor output before the master fader and playback trim. Juice is not a peak limiter.

## Connections and Mixer / FX

Open Connections to follow the playing bank. Hover to trace, click to pin, then use Solo view to hide unrelated wires without changing audio. Click a wire to inspect it. Drag a rhythm onto a compatible patch destination to prepare a change in the inspector. Hold auditions the change. Add and Replace commit it. Sleeping reveals displaced routes. Double-click a destination to open its controls. Motion toggles travelling dots.

Mixer / FX has separate strips for drums, mono bass, keys, sampler, both synth layers, Resonator and backing. The drum machine has one strip for the whole kit. Pattern levels shape the individual parts before the mixer. M mutes a channel and S solos it. The amber Solo button in the toolbar clears all solos. The master controls the complete output after tape playback.

Drag a dial up or right, hold Shift for fine adjustments, or use the arrow keys. Double-click to reset. The V knob in an instrument header controls its strip level. Knobs 1, 2 and 3 feed the same three shared effects from every strip. All sends start dry. Try 25 on drums FX 1 and 40 on keys FX 2. Each slot can run Room, Hall, Delay, Tape echo, Chorus or Flanger. Delay values follow tempo, with a dot for dotted notes. Return adjusts wet level for everyone and Bypass silences that return. Volume, pan, mute and solo affect the dry signal and new sends. Tails can decay after a mute.

Choose Trace buses in the mixer to follow post-fader sends. Click a return to see and adjust every contributing send, or a channel to edit its volume and three sends directly on the map. Sleeping includes zero sends. Save a set to keep the mixer and effect settings.

## The instruments

Instruments opens Band with a live program monitor, the six-part drum machine, the sampler, the bass synth and Resonator further down. Choose Drums, Bass, Sampler or Resonator in the workspace menu to focus. Each panel can be moved, resized, hidden and locked independently. The same instrument plays in every view.

- **Drums** has six sound slots and 16 buttons per row. The first three share Kick, Snare and Hat in Patterns. Clap, Open hat and Tom are additional clocked lanes. These names identify destinations even after changing their sounds. Choose one of four kits and press Load kit, or assign one of 16 built-in sounds or a shelf sample per part. Each pad auditions the live sound. Click a step to write or clear it. Shift adds an accent. Double repeats a hit. Select a row for level, probability and length. M silences its audio while links can still drive pictures. Bass has its own channel.
- **Bass** is monophonic. Select a preset or shape the two oscillators, sub, glide, four-stage resonant filter, envelope and drive. The scope reads the filtered output. Write notes on the piano roll. Select another register to reach other pitches. A second click removes a note. Slide connects a note to the next step. The independent pitch loop can have a different length from the rhythm. Use MIDI to connect, select the device, then enable KeyStep. Record writes pitches and accents on the nearest sixteenth. Held notes use last-note priority. Notes outside the roll fold by octaves. Record does not capture note-off duration. Gate sets the duration.
- **Sampler** imports audio or grabs a bar of the mix. Drag the trim controls, choose Keys or 16 slices, reverse, loop or reduce the resolution. Lay 16 replaces the chord sequence with slice triggers. The shelf is shared with the drum machine and Resonator. Drum one-shots use the first second.
- **Resonator** is the separate polyphonic synth. The two additional Synth layers remain available for stacked instruments.

## One window for POST

The Windows app starts borderless on the primary screen every launch. F11 toggles window mode. Escape leaves full screen and Alt+F4 exits. Output is the separate clean projector window. POST uses the PC's WebView2 runtime and a dedicated profile. The optional HTML edition still runs in a normal browser.

## Pictures

Open Pictures to see the 35 Living Ink recipes. Hover to animate one. Choose a deck and click a tile to see it privately. Solo selects one picture. From and To choose the two ends of a blend. Move Morph or select a Cycle. Take now publishes the prepared picture and mix. Queue uses the desk boundary. Cancel cue withdraws it. The outline marks the private selection and LIVE identifies the active pair.

In Perform, four small pictures isolate Zoom, Tint, Tilt and Mirror on the input before tape. Each includes the current source, effect amount and recent history. Click one to inspect its wiring. The inspector shows the selected source and destination. Meter bars on the six mixer rows sample their audio. The matrix source column shows control activity. Scopes are for performance feedback, not calibrated level measurements.

## Studios and Score

Open Library while stopped. Select Audiovisual, Groovebox, Ambient, Tape Studio, VJ, Live Keys, Laboratory or Empty and press Load. Previous set swaps the last two sets. Save before experimenting. Make startup stores your current show for the next launch with built-in media and up to 48 KB of settings. Reset startup returns to factory behaviour next launch. The desktop and web editions have separate stores. To recover from a bad startup use POST.exe --factory. Empty keeps the moving background and starts with no notes or backing.

Use the Tape workspace to operate the same eight-slot recorder as the Desk. The Score workspace records macro movements and routing scene recalls alongside existing controls. Store scenes first. During playback press Record, recall scenes, move macros, use Marker and press End take. Play starts at the next beat. Stop moves releases automation. Score uses the current scene slots and stores their numbers. Keep the show with the score.

## Tidal Glass

With transport stopped, use Open to choose Tidal-Glass.json from the Windows folder. Start. The piano follows Orbit, with a five-step velocity pattern against a different gate loop. Choose Macros. Set Picture + filters to 4 beats and alternate scenes I and II. Scene I runs stepped automation, scene II gives Macro A control of zoom and tint. C darkens the bass. Try the four workspace views below.

- **Expression** lets velocity, gate and automation loop at different lengths. Press Shape for a starting pattern. Click the lane name to bypass it. Pendulum plays the end points once. The first two lanes affect sequenced synth layers and Resonator. Automation can drive picture or filter inputs.
- **Macros** provides four shared controls. Wire demo replaces five connections in one undoable edit. For custom links click a macro, choose a destination and set From, Depth and curve. From 90 to Depth 10 inverts the response. Click Learn and move an unassigned MIDI knob. Cross the displayed value for pickup. Clear with ×. Macro CC assignments take priority over other MIDI actions while Studio is open. Bindings travel with routing scenes.
- **Vision** measures brightness, motion and abrupt changes in the selected region of the previous program frame. A Cut pulse has a 280 ms cooldown. Try Motion into Keys LP. These measurements include the program effects.
- **Rhythm** puts Patterns and the four free sequences together. In any workspace click the dot on two panel headers until they have the same letter. Drag the group by either header in Snap or Free. The diamond and collapse affect both. Click the letter through D back to the dot to ungroup.

Hold in the inspector temporarily replaces a link. Releasing, losing focus or switching workspace removes the preview. Use Mute beside an individual link to silence it without deleting its settings. A scene morph blends picture and filter values while discrete notes and sources switch on the selected grid. A further patch edit ends the morph.

## Play Resonator

Click Start, open Studio and choose the Resonator workspace. Enable the instrument and set Play From to Orbit for an immediate pattern. Try Piano, FM and Cloud against the same rhythm. Choose Keys only to play freely. Use A W S E D F T G Y H U J K or a connected MIDI keyboard. The default chord source needs a chord pattern. Use Panic to release stuck notes.

Compare two sound settings with A/B. Load a short sample to put it on the shared shelf and explore the Sample patch. Resonator uses the POST clock, mix and tape recording path. It runs up to 12 voices and stays off until you enable it. Switch it off to return live keyboard sound to the groovebox.

## First performance

Extract the whole Windows folder and run POST.exe. For the offline edition open POST-Web.html in desktop Chrome or Edge and click Studio. Start unlocks audio. The built-in Transit groove plays over Solar tide. The track fader is down to avoid doubling the rhythm. Desk ↗ returns to the original controls and terminal without stopping. Use Output for the clean projector feed.

1. Select Compose. In Free sequencers place four hits on Seq A. Set Length to 7. Click the Seq A row name, choose Bass in Link inspector, then Replace. The existing bass notes keep playing with your new rhythm.
2. Choose Zoom and press Add. The kick still drives zoom and your seven-step rhythm joins it. Select Film A → Seq A to advance slices with those hits. Return to Transport for normal film playback.
3. Choose Sound. In Synth layers set I to Seq A and Glass pluck. Try Minor run. Set II to Orbit and Silk pad, then Hold chord and Add chords. Switch to Compose to play Film A with Keys live. Select MIDI and an input first. Use Desk → Groovebox → Chords to record notes.
4. Select Patch. A filled dot is a normal connection, an open dot is suspended, a diamond is a replacement and + is an addition. Choose a cell to inspect it. Depth, hit division and accent filtering apply when you press Replace, Add or Update. Unplug removes one link. Off silences an input. Restore clears overrides on that input.
5. In Sound or Compose use Store then I–IV to save a routing scene. Click a filled slot to recall it. Set Now, Next beat or Next bar before patching. Cancel removes a pending patch. Undo link reverses a routing change.

## The desk

Drag a header. Resize at the bottom right. Alt bypasses snapping. Focus a header and use arrows to move or Shift + arrows to resize. Diamond locks layout. Minus collapses and × hides a view while it keeps playing. Panels + brings it back. Use Free for overlapping boxes or Rack for automatic arrangement. Reset view leaves locked panels in place. The curved arrow undoes a layout change. View ↓ saves all layouts to a .postview file and ↑ restores them. Windows saves workspace layouts in the local POST profile. Export a copy before changing computers. Offline browser storage depends on the browser profile and file location.

Perform lock protects patch and layout edits in Studio. Scene recall, mix and playing controls remain available. Panic stops the transport, releases live notes and closes the mic. Mute and Blackout are independent. Ctrl + Alt + S stops. Ctrl + Alt + M mutes. Ctrl + Alt + B blacks out.

## Timing in a room

Auto follows the digital backing. Enter BPM or tap for manual timing. Start first, then click Mic to grant the default input access for local rhythm analysis. No mic audio is mixed, recorded or transmitted by POST. The mic clock follows repeated low attacks, waits for consistent timing, limits each tempo correction and free-runs when evidence fades. Hold in the status field is automatic. The Hold button forces Held until Resume. Click Mic again to disconnect at the current BPM. Click Manual to return to automatic backing detection.

Half and double time are ambiguous. The clock favours the last reliable pulse. For an intentional octave change tap the pulse, then re-enable Mic. Backing audio plays at its original rate. Use a low Track setting to play along with a band. Verify downbeats, input latency and room spill by ear.

## Signal flow

Patterns edits on the live bank take effect immediately. Select another bank to prepare a draft and Take draft to publish it. In Patterns, source names represent event rows, including the four visual rows. A visual destination following a drum ignores its own steps until you link its raw row or choose Steps on the original desk. Mute lane stops the sequence from feeding its branches. M in Mix silences only the corresponding voice. Routed levels use source strength and destination trim.

Free sequencers, Orbit, synth layers, film source and links belong to the routing scene. Free step edits are immediate. The independent pitch loop uses the first N bass notes. A synth layer can use that lane, the latest chord or an arpeggio. Empty chord patterns use an A minor fallback for layer chords. The sound-source panel uses factory sounds and the first second of each sample on the session shelf. The poly sampler retains its full trim and playback controls. Film A uses up to sixteen slices. With Keys live the last held note selects a slice and release returns to transport.

Bass LP and Keys LP darken their instruments as the signal rises. Try Light → Keys LP at 80%. Motion and Light analyse the preceding program frame. Recorded path axes loop on the beat as patch sources. Hit and the measured bands use audio. Wave is a continuous beat-synchronised oscillator.

## Save and recover

Save captures the desk show, live and draft banks, sampler shelf, routes, four routing scenes, free patterns, paths and Score. Retain original imported movies, stills and backing files alongside the JSON. Stop before Open. Use the separate tape, set and MIDI map saves as before. Save patch exports only the current routing scene. Opening a patch can be quantised without stopping. Avoid very large show saves during critical passages.

This beta has a fixed inventory of panels, sources and destinations. Independent windows for each module, arbitrary control panels, unrestricted feedback and audio-path crossfades are future work. The local operator contract exposes patch and panel operations with revision checks. Assistant preview scope cannot perform them. Real hardware, projector latency and venue timing need rehearsal.

