Paseo Intelligent UI renders structured interactive native cards and restricted zero-script HTML/SVG visual cards directly in Paseo agent timelines.

How it works

The server injects the render_intelligent_ui tool and concise prompt guidance into interactive non-background agents via the agent.open.before hook. When invoked, the server validates the payload schema and serialized UTF-8 byte size (up to 56 KiB) and appends a plugin timeline item. The client renders native cards with React Native primitives across desktop, web, and mobile, and renders whitelisted zero-script HTML/SVG snippets in an isolated sandboxed iframe on web/desktop (with summary fallback on mobile). Native actions freeze a draft preview outside the card and insert into the target agent composer only after explicit user confirmation.

Setup

Requires Paseo 0.18.1 or later on the daemon and app. Configure whether tool injection is enabled and the maximum inline HTML height in Settings > Plugins > Intelligent UI. Use the /ui-demo slash command inside an agent session to append sample native and static HTML/SVG cards.

Capabilities and limits

Reads agent timeline history on demand for the UI Stage agent panel and writes plugin timeline items to the current agent when the tool or /ui-demo is invoked. Does not transmit data to external services. HTML preview enforces a strict tag/attribute/CSS whitelist with zero script execution and no external resource loading.
