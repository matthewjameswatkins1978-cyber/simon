# POST Studio preview

Use the existing Windows checkout on branch post/studio-c. From its root run node post/serve.mjs and open http://127.0.0.1:47823/post/index.html. This preview uses the built SIMON exhibit worker. Run npm ci and npm run build:exhibit in a fresh checkout to reproduce the worker. No change to the release branch. The old preview on 47822 is independent.

## Using the prompt

- Run executes SIMON locally. Try “make me a nice drawing with two circles”, then “add two squares”. A small grammar converts simple named colours and counted circles and squares into inspectable SIMON records. It supports up to twelve shapes. The latest picture is the edit target. Older versions stay in history.
- Send to Pi starts an ephemeral local Pi RPC process when needed. For a direct request use @Pi followed by a space and your question. Some common English openings select Pi automatically. Check the action label before sending. Local only disables assistant requests. Pair is an alternative for a running peer using post/peer.mjs at 47823. It does not wake a sleeping external chat.
- Automatic Pi runs a separate process using the installed Windows Pi launcher under .pi/agent/bin and your default provider account. Model usage may be billed. Questions share text, revision, layout, up to 16 definition excerpts, the latest small scene and up to four selected result excerpts. The local process reuses one session for up to six requests or two idle minutes. Changing workspace starts fresh. No replay of previous chats. The automatic route disables tools, extensions, MCP and context files. A cancellation ends the local request and may not prevent provider billing.
- The browser reports starting, agent acknowledgement, reply text, elapsed time, cancellation and timeout. One automatic request at a time. You can still run local SIMON. Late drawings require an explicit click after a workspace change. Pi drawings use bounded circle and rectangle data. A strict adapter emits SIMON source, not HTML. Previews use the exhibit profile and its presentation permission, with no plan or execute operation exposed. Expand Source & data for the actual code.
- A browser speech service is optional. Nothing is sent to Pi while dictating. Review the draft and press Send.

## Evidence on 21 December 2026

Windows, headless Chrome 159.0.8154.60, base 4afc967. With the server running, node post/studio.test.cjs exercises local drawing and routing. Set PW to a Playwright module path if needed. POST_LIVE=1 enables two real model requests. Other checks are node post/model.test.mjs, node post/browser.test.cjs and node post/conversation.test.cjs. Live requests consume provider usage.

Observed local Enter through two animation frame callbacks for the two circles, square addition and combined drawing took 152, 63 and 57 ms respectively. Direct Pi activity appeared after 27 and 16 ms. A cold question about the composition took 6497 ms. Follow-up took 2373 ms. In a separate live run Pi produced one circle and one rectangle in 6497 ms to the DOM check. These are individual observations, not guarantees or physical display timings. No comparative ChatGPT speed test. No claims of full multimedia or hardware qualification.
