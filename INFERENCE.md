# Krikbuzz model service

The public simulator has a finite set of 247 deliveries. An absolute sequence identifies every release. We run the [SmolLM2-135M-Instruct model](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) with [Q4_K_M weights](https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF) through llama.cpp on CPU. This is a small language model with limited reasoning and multilingual coverage. Only the model service needs its dependencies. Score delivery never waits for inference.

## Local setup

Use a separate checkout on Linux x64 with Node.js 24. The install below selects the CPU binary without downloading optional GPU packages. The model is about 101 MiB. The downloader pins a revision and verifies the file digest.

```sh
npm install --no-save --ignore-scripts --omit=optional node-llama-cpp@3.22.5 @node-llama-cpp/linux-x64@3.22.5
node inference.mjs --download
node inference.mjs --cache
node --test edge-demo/test/*.test.mjs
node inference.mjs
```

Before starting, provide a random INFERENCE_KEY of at least 32 characters through a server secret. Set LLM_API_KEY to the same value in the match server, LLM_URL to the model server's /v1/chat/completions endpoint, and LLM_MODEL to SmolLM2-135M-Instruct. Use HTTPS between hosts. Never put the key in React or commit it. The service only implements the narrow request shapes used by this app. GET /health becomes available once weights are loaded.

## Which facts reach the model?

- Commentary uses the batter, bowler, shot and result from one delivery. At each token, a grammar limits the output to valid calls for that delivery. The cache script generates a full line for each slot. The match server can serve it immediately even on a cold start. Regenerate the cache and run the tests whenever the fixture changes.
- For questions, the model chooses a topic. The API checks that topic against its own supported intents and derives every number from the recorded balls. A model response can never replace a stored statistic.
- For chat, a local filter handles clear abuse. The service classifies text without account identifiers. A short message can be ambiguous and moderation can miss abuse or reject a valid message.
- For summaries, the model picks a headline for the completed innings. The underlying highlights are computed by the scorecard.

A single inference context bounds memory. A busy server returns 503. A timeout, invalid output or unavailable service uses local fallbacks. The model is an aid to a deterministic cricket app. It cannot answer arbitrary cricket trivia.
