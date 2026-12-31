# SIMON with Luna for Windows

The SIMON shortcut launches a Windows executable that starts a loopback-only Node host and opens the REPL in a Chrome app window. The original offline SIMON.html still works without the host. Keep edits in the editor and save .simon files before closing. Conversations are temporary.

To rebuild, put these desktop files, a SIMON.ico and the standalone exhibit/repl.html renamed SIMON.html together in a user-owned directory. Compile Simon.cs with the Windows .NET Framework 4 compiler targeting winexe, x64 and the icon. Use Node 24 and Chrome in their default Program Files locations. The Windows user environment variable OPENAI_API_KEY must be provisioned separately. Never embed it in a browser bundle or distribute it. The host targets gpt-6-luna only.

## Using the panel

Press Enter to send text. Mic starts a local recording and Finish stops it. Chrome asks for microphone access. Windows en-GB dictation processes up to 30 seconds in memory. Review or edit the text and press Send. Win + H is another option in the text box. Read replies aloud uses a local English browser voice if available. Cancel stops requests or recording. Clear removes the conversation from the panel.

Sending shares the instruction and recent conversation with the configured API. Include code and result summary also sends the current draft, a bounded result or diagnostic excerpt, and catalogue context. Switch this off for general questions. Context changes reset the conversation sent to the model. Do not include credentials or private data you do not intend to share. The host requests store=false. API charges may apply. The model has no filesystem, network tools or device grants. Proposed edits are checked against the current SIMON workspace and only applied by the operator.

## Checks

Use a separate Chrome profile with a synthetic WAV input for voice tests. Confirm the transcript before sending, then check a conversational follow-up, preview, apply, undo, and the rejection of foreign-origin requests. A real API check uses the configured project. Do not run one automatically during builds.
