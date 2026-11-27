# Sliding Doors

An iPhone-first app (it runs on the iPad and the Mac too) for talking with experts
at the far edges of their fields. Knowledge has grown so specialised that it is hard
for anyone outside a profession to hold a real conversation with someone inside it.
Sliding Doors gives you a way in: pick one of 150 professions, and the conversation
opens on a question that gets at what practitioners know and outsiders rarely hear.

The expert is an AI speaking as an experienced practitioner of the role. It is told
to talk from practice, to gloss its terms of art, to separate settled practice from
live disagreement, and not to invent statistics, studies or cases
([src/lib/ai/prompts.ts](src/lib/ai/prompts.ts)).

The questions come from the *Technical Conversation Atlas*
([data/](data/)): 30 fields, 150 roles, five expertise topics per role, one open
question per topic.

It is built on [Nudge](https://github.com/laffan/nudge): the same stack (Tauri 2,
React, a Rust core), the same AI settings and usage log, Nudge's chat column, and the
editor column turned into the **desk**, for voice and notes.

## The screens

- **Conversations.** The home screen on the iPhone, a sidebar on the iPad. Each row is
  the expert's role, its field, and the topic the conversation opened on.
- **New conversation.** Search the 150 roles (by name, field, or anything in their
  topics: "glaze", "triage", "load calculations"), browse them by field, or press
  **Surprise me**. Then **the opening**: one of the role's five questions, chosen at
  random. **Another question** draws a different one, the five topics are listed
  underneath to pick from, and **Reword** lets you ask it your own way. **Begin**
  asks it.
- **The conversation.** The opening question as a card at the head, then the
  conversation. Under the expert's latest reply, follow-ups for keeping up with an
  expert (*Simpler, please*, *An example*, *Go deeper*, *Where do experts disagree?*,
  *What do outsiders get wrong?*) and the role's **next topic**. Each reply can be
  read aloud, saved to your notes (the whole reply, or just the words you've
  selected in it), or copied. The **⋯** menu copies the conversation and notes as
  Markdown, and shows what the conversation has cost.
- **The desk.** On the iPhone, the dock at the foot of the conversation, with three
  tabs: **Type** (the composer, with dictation), **Talk**, and **Notes**. On the iPad,
  a column to the right of the conversation with Talk above Notes, so you can listen
  and write at once.
  - **Talk** is a spoken conversation. Tap the button and speak; a pause ends your
    turn. What you said is written down, sent, and the reply is read aloud as it
    streams in. With **Hands-free** on, it listens again when the expert finishes;
    tapping while the expert is thinking or speaking interrupts it. Everything said
    lands in the conversation as text, so talking and typing mix freely. Talk keeps
    going while you switch to the Notes tab (its tab shows a dot).
  - **Notes** are kept with each conversation, as Markdown. Passages saved from the
    replies arrive as quotations; the microphone dictates at the caret.
  - **Dictation** in the composer puts what you say into the box to read over before
    sending.

## Voice: services and costs

Settings → Voice chooses who listens and who speaks. Prices are OpenAI's published
rates ([pricing](https://developers.openai.com/api/docs/pricing), November 2026);
the app logs an estimate of each request under Settings → Usage.

| | Service | Cost |
|---|---|---|
| **Listening** | OpenAI `gpt-4o-mini-transcribe` (default), with the profession's topics as hints so terms of art come back spelled right | $0.003 a minute heard |
| | OpenAI `gpt-4o-transcribe` | $0.006 a minute |
| | The device's own recognizer, where the web view offers it | free |
| **Speaking** | OpenAI `gpt-4o-mini-tts` (default), told to speak in the expert's manner | about $0.015 a minute spoken (billed by token; the per-minute figure is OpenAI's launch estimate) |
| | OpenAI `tts-1` / `tts-1-hd` | $15 / $30 per million characters |
| | The device's system voices | free |
| **The expert** | Claude Opus 5.5 by default (Settings → AI: any Claude or OpenAI model) | per token; spoken turns ask Claude for less deliberation (effort low) so it answers sooner |

Without an OpenAI key, hearing and speaking fall back to the device.

This is a chained pipeline (speech → text → the expert → speech), so every turn uses
the same expert model as typing does, and costs a fraction of a cent of speech per
minute on top of the model. Speech-to-speech models (OpenAI's `gpt-realtime-2.1`,
Google's Gemini Live) answer faster and can be interrupted mid-word, but the expert is
then the voice model rather than Claude or GPT; see
[README_TECHNICAL.md](README_TECHNICAL.md#not-yet-done) for where one would fit.

## Settings

- **AI.** An Anthropic and an OpenAI key (Save, Test, Remove; a saved key is never
  shown again), the service and model that play the expert, and Claude's effort for
  typed turns.
- **Voice.** As above, plus the OpenAI or device voice, the speaking rate,
  hands-free, quicker spoken replies, and the transcription language.
- **Usage.** Estimated cost by model and by day: the expert in tokens, transcription
  in minutes heard, speech in characters spoken.
- **Appearance.** Theme, text sizes, and whether the follow-ups show.

## Build

Requires [Node.js](https://nodejs.org/) 20+, [Rust](https://rustup.rs/), and the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/); the iPhone and iPad
build needs macOS and Xcode.

```sh
npm install
npm run dev            # the interface alone in a browser, with a scripted expert (no Rust, no model)
npm run tauri dev      # the desktop app in development
npm run ios:init       # once: generates the Xcode project (src-tauri/gen/apple)
npm run ios:dev        # on a device or the simulator
npm run ios:build
```

After `npm run ios:init`, open the generated Xcode project and set your signing team
(or set `APPLE_DEVELOPMENT_TEAM`). The microphone needs `NSMicrophoneUsageDescription`,
which `src-tauri/Info.ios.plist` provides; Tauri merges it into the generated
Info.plist. Plist changes need a rebuild and reinstall, not a hot reload.

`npm run atlas` rebuilds `src/data/atlas.json` from
`data/technical_conversation_atlas_750_questions.md` after the questions are edited.

## More

[README_TECHNICAL.md](README_TECHNICAL.md) covers how the app is put together: the
source map, a turn end to end, the voice pipeline, storage, and the rules for
changing it.
