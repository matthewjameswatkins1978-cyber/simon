# Performing with POST

**Beta 12 update** — Use the current Groovebox guide and Windows README for recording, motion release and safety. The whole-BPM clock follows isolated backing in Auto mode. Manual and Tap override it. Historical references below to a fixed 120 BPM clock and future sequencing describe the 0.7 prototype.

## Historical workflow · 0.7.0 beta 2

## Try a live change

1. Start Pulse. Leave Solar tide playing on A. The four lights in the header follow the 120 BPM performance clock. The audio strip below Program listens for bass attacks and estimates the track tempo independently.
2. Click Program or Audio to open Groovebox. Raise Beat push to about 30% and watch the slight zoom on each hit. Move back to Private cue. Neither view change restarts playback.
3. Select Living Ink for B and set its cycle to Music. Try the From and To selectors. B only sets the private mix. The audience still sees A.
4. Set Blend to 1 bar. Set the adjacent launch boundary to Bar and press Take next bar. Both pictures keep moving during the dissolve. Take now remains an immediate cut, even if a cue is waiting.
5. Drag live Morph and release. The cycle continues from the new position. Choose Manual to hold the interpolation. Motion within the drawing can still continue. Freeze explicitly holds the whole picture.

## What other instruments teach us

| Reference | Useful interaction | POST decision |
| --- | --- | --- |
| [Resolume Beat Snap](https://resolume.com/support/en/7/clips) and [parameter animation](https://resolume.com/support/en/7/parameter-animation) | Quantised launches, parameter cycles and music response serve different purposes. | Separate launch boundary, duration and modulation source. Keep a direct cut. |
| [VDMX audio analysis](https://docs.vidvox.net/vdmx/vdmx_plugins.html) | Frequency bands supply reusable controls. | Read the shared audio tap once. Let private and live pictures observe the same signal with independent settings. |
| [Synesthesia audio signals](https://www.synesthesia.live/docs/ssf/audio_uniforms.html) | Sustained energy, transients and beat events have different musical uses. | Integrate energy for motion. Use short decaying pulses for attacks. A sustained bass note should not repeatedly retrigger a zoom. |
| [TouchDesigner audio analysis](https://docs.derivative.ca/Palette%3AaudioAnalysis) | Expose several kinds of sound information for routing. | Start with three levels and attack history. Add explicit destination, depth and release controls before exposing a large routing editor. |

## Boundaries and next tests

The kick detector measures a low-pass envelope on the existing silent meter branch. It compares 512-sample windows with a running floor and the previous window, with a 190 ms retrigger guard. Baby Sound estimates tempo over up to 16 recent attacks after five hits. A weak estimate is hidden. Two seconds without an attack clears the estimate. This is a likely pulse, not a downbeat or a bar detector. Half-time and double-time ambiguity, syncopation and bass-light music need listening tests.

The show clock stays at 120 BPM. A detected hit can animate the picture but cannot retime a committed cue. A future Follow control should show the proposed tempo and phase, support tap and downbeat correction and commit through Baby Connect at an explicit musical boundary. Test with straight drums, swing, ambient passages, tempo changes and silence before enabling automatic follow.

A scheduled take uses one outgoing look and one incoming look with a smooth crossfade on the shared transport. It does not interpolate arbitrary movie geometry. A new take supersedes an unfinished blend. Living Ink still interpolates geometry within its pair. The current Groovebox is a signal monitor and modulation control. Sequencing, live track replacement and external sync remain open. A browser suspension interrupts sound until resumed. Device underruns and HDMI presentation need hardware qualification.
