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
editor column turned into the **desk**, for voice and the profession's lexicon. Text and voice are two
separate modes, each on its provider's own API ([below](#text-mode-and-voice-mode)).

## The screens

- **Conversations.** The home screen on the iPhone, a sidebar on the iPad. Each row is
  the expert's role, its field, and the topic the conversation opened on.
- **New conversation.** Search the 150 roles (by name, field, or anything in their
  topics: "glaze", "triage", "load calculations"), browse them by field, or press
  **Surprise me**. Then **the opening**: one of the role's five questions, chosen at
  random. **Another question** draws a different one, the five topics are listed
  underneath to pick from, and **Reword** lets you ask it your own way. **Begin**
  asks it. Under the profession's name, **Introduction**, **Anecdote** and
  **Lexicon** open its profile, its invented story and its thirteen terms to read
  first. They come from the app's own data, so they work offline, with no key and no
  conversation started.
- **The conversation.** The opening question as a card at the head, with two buttons
  under it: **Tell me about your work** and **Tell me a story from your work**. Their
  answers come from the companion files in [data/](data/), straight away and at no
  cost: the profession's profile (what it is, the working day, how expertise is
  acquired, examples, its areas of judgment), and a first-person story from its work.
  The story is invented, and says so; the profile is labelled as written for the app.
  Each button goes once it has been used; a starter not yet used is also offered among
  the follow-ups later on. Then the conversation: one transcript for everything said,
  typed or spoken. Under each of the expert's replies: **Copy** and **Read aloud** (in
  the chosen voice). Under the latest text reply, follow-ups for keeping up with an
  expert (*Simpler, please*, *An example*, *Go deeper*, *Where do experts disagree?*,
  *What do outsiders get wrong?*) and the role's **next topic**. The **⋯** menu copies
  the conversation as Markdown, and shows what it has cost.
- **The desk.** On the iPhone, the dock at the foot of the conversation, with three
  tabs: **Type**, **Voice**, and **Lexicon**. On the iPad, a column to the right of the
  conversation with Voice above the Lexicon.
  - **Lexicon**: the profession's thirteen terms with plain definitions, its own five
    first, then the eight its field shares. Terms that have come up in the conversation
    are marked; **came up** scrolls the conversation to the first mention.
  - **Topics covered**, folded at the foot of the lexicon: open it for an outline of the
    conversation so far, made by the text model. Each topic and point is a link that
    scrolls the conversation to where it came up. It is made when first opened and
    kept up to date while open; **Refresh** remakes it.

## Text mode and voice mode

The two modes are separate, and each uses its provider's own API end to end. Nothing is
spoken by the device's voices, and nothing is dictated into text.

- **Text mode** (the default): what you type goes to the text model chosen in
  Settings → AI (Claude Opus 5.5 by default, or any Claude or OpenAI model), which
  answers in text.
- **Voice mode**: a live spoken conversation through **OpenAI's Realtime API**. The
  Realtime model hears you, decides when you've finished, and answers aloud itself
  (speech to speech, no separate transcription or text-to-speech steps). You can
  interrupt it by speaking. While voice is on, the transcript fills in as you go (your
  side is written down by a transcription model, the expert's as it speaks).
  - **Typing a question pauses voice**: the voice session ends (everything said is
    kept), the text model answers in text, and the Voice panel reads **Resume voice
    conversation**. Resuming carries on from the whole transcript.
  - Start it from the **Voice** tab (or column), or with **Begin by voice** on a new
    conversation, where the expert answers the opening question aloud.
  - The voice session is told the expert's instructions and the conversation so far,
    so you can switch modes mid-conversation: voice picks up from the text, and text
    mode reads the voice turns as part of the conversation.
  - **Voice** shows who is speaking and the microphone's level; **Mute**, tap the
    button to stop the expert mid-answer, **End voice**.
  - **Change the voice** from the Voice panel at any time. OpenAI fixes a session's
    voice once it has spoken, so a live conversation reconnects in the new voice and
    carries on from the transcript (a second or two).
- **Anthropic doesn't offer a voice API** (as of November 2026: no audio input,
  output or realtime session in the Claude API). Claude answers in text mode; voice
  mode is OpenAI's.

### Voice costs

From OpenAI's [pricing page](https://developers.openai.com/api/docs/pricing)
(November 2026). Realtime is billed per token, audio and text separately; the app logs
each response's actual usage under Settings → Usage and adds it to the conversation's
cost.

| | Model | Price per million tokens | Roughly |
|---|---|---|---|
| Voice (default) | `gpt-realtime-2.1-mini` | audio $10 in / $20 out (cached in $0.30); text $0.60 / $2.40 | 3¢ a minute |
| Voice | `gpt-realtime-2.1` | audio $32 in / $64 out (cached in $0.40); text $4 / $24 | 10¢ a minute |
| Your side of the transcript | `gpt-4o-mini-transcribe` (or `gpt-4o-transcribe`) | $1.25 in / $5 out | 0.3¢ a minute |

**Read aloud** and the **voice samples** also use the Realtime API, with the voice model
chosen in Settings → Voice, so they sound as the voice does in a conversation. (OpenAI's
text-to-speech models shut down on January 6, 2027, and OpenAI points to the Realtime
API instead.) A reply of 200 words costs roughly 4¢ to read with the mini model; a sample
costs a fraction of a cent. Each is kept once heard, so playing it again is free until
the app closes. **Topics covered** is made by the text model and costs about as much as
a reply.

The per-minute figures are my estimates, not OpenAI's: OpenAI counts a token per 100 ms
of your audio and per 50 ms of the model's, and each reply re-reads the conversation,
mostly at the cached rate.

## Settings

- **AI.** An Anthropic and an OpenAI key (Save, Test, Remove; a saved key is never
  shown again), the service and model that answer in text, and Claude's effort.
- **Voice.** The Realtime model, and its voice (Marin by default) from a list where
  each voice has a **Sample** to hear it; the model that transcribes your side, how soon the expert takes its turn after you pause, and noise
  reduction for a phone held close or a device at arm's length.
- **Usage.** Estimated cost by model and by day, in tokens: the expert in text, the
  expert in voice, the transcription of your side, Read aloud and samples, and Topics
  covered.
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
(or set `APPLE_DEVELOPMENT_TEAM`). Voice needs `NSMicrophoneUsageDescription`, which
`src-tauri/Info.ios.plist` provides; Tauri merges it into the generated Info.plist.
Plist changes need a rebuild and reinstall, not a hot reload.

In the browser preview (`npm run dev`), voice mode runs against a scripted stand-in
of the Realtime service, so the transcript and controls can be tried without a key.

`npm run atlas` rebuilds the app's data after any file in `data/` is edited:
`src/data/atlas.json` (fields, roles, questions, from
`technical_conversation_atlas_750_questions.md`) and `src/data/roles/<role id>.json`
(each role's profile, story and lexicon, from `technical_professions_150_profiles.md`,
`invented_professional_anecdotes_150.md` and `professional_lexicon_150.json`). The app
loads a role's file only when a conversation with that role needs it.

## More

[README_TECHNICAL.md](README_TECHNICAL.md) covers how the app is put together: the
source map, a turn end to end, the voice pipeline, storage, and the rules for
changing it.
