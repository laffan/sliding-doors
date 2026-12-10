# Sliding Doors: technical guide

For contributors and coding agents: how the app is put together, and the rules for
changing it. [README.md](README.md) covers what the app does and how to build it.

## Rules

Nudge's rules (and Hush's and Zotero Helper's before it):

1. **700 lines at most per code file** (`npm run check:lines`, part of `npm run build`).
   When a file approaches the limit, split it along feature lines.
2. **Split by feature, not by size.** Add a new feature as a sibling module rather than
   growing an existing file. No `utils` junk drawer.
3. **Open each module with a comment** that says what it is for and why it works the way
   it does. Comments explain intent; they don't restate the code.
4. **Keep this document current** in the same change as the code.
5. **Colours come from `src/styles/tokens.css`,** so both appearances follow them.

## Stack

- Tauri 2, targeting iOS (iPhone first, iPad), with macOS for development.
- Frontend: React 18, TypeScript, Vite, zustand.
- Rust core: reqwest (rustls with webpki roots, as Nudge uses, because iOS has no
  enumerable trust store), with `multipart` for starting voice sessions.
- Voice: OpenAI's Realtime API over WebRTC, from the web view (`RTCPeerConnection`).
- No on-device language model (Nudge's llama.cpp engine is left out): the expert needs
  a frontier model to be worth talking to.

## What came from Nudge

| Nudge | Here |
|---|---|
| `src-tauri/src/ai/` (Anthropic and OpenAI streaming, SSE, model lists) | the same, minus `local.rs`; `ChatRequest` takes an `effort` override |
| `settings.rs`, `usage.rs`, `error.rs`, `state.rs` | the same shape; settings hold `uses`, `voice`, the keys and `effort` |
| `storage.rs` (documents) | conversations, with the list's index |
| `lib/documents.ts` (coalesced saves) | `lib/conversations.ts` |
| `lib/ai/chat.ts`, `models.ts`, `usage.ts` | the same flow (text mode); usage also logs voice |
| `components/chat/ChatPanel`, `MessageBubble`, the composer | the conversation, with starters, follow-ups and voice turns |
| `DocumentPane` (the editor column) | the desk: Voice and the Lexicon |
| Settings → AI (Authentication, Uses, Usage) | Settings → AI, Voice, Usage, Appearance |
| `tokens.css`, the iA Writer Quattro face, `Resizer`, icons | the same |

Left out: sources, PDFs, Zotero, reviews, Suggest placement, Hush's editor shortcuts and
writing modes, the on-device model, and `ios.rs` (the iPad's hidden status bar and the
hardware-keyboard hand-off; this app keeps the status bar, as an iPhone app should).

## Source map

```
data/                       the question atlas: the Markdown and the workbook it came from
scripts/build-atlas.mjs     data/ → src/data/atlas.json and src/data/roles/ (npm run atlas)
src/
  App.tsx                   narrow (one screen at a time) or wide (list | conversation | desk)
  main.tsx                  bootstrap; iOS class; the visual-viewport tracking
  data/atlas.json           30 fields → 150 roles → 5 topics (id, title, question)
  data/roles/<id>.json      each role's profile, story and lexicon (loaded on demand)
  components/
    ConversationList.tsx    the home screen / sidebar; Surprise me
    Picker.tsx              new conversation: who (search, browse by field, random), then
                            the opening (one question at random, Another, Reword, Begin)
    RoleReader.tsx          the opening's Introduction, Anecdote and Lexicon: the role's
                            file read before beginning, with no conversation
    chat/ChatPanel.tsx      head and menu, the opening card, messages (and a live voice
                            session's turns), follow-ups; the wide and narrow arrangements
    chat/MessageBubble.tsx  a message; the expert's tools (save, copy); live voice turns
    chat/Composer.tsx       typing, always to the text model (pauses a live voice session)
    desk/Desk.tsx           the desk column (wide) and the dock with its tabs (narrow)
    desk/VoicePanel.tsx     voice mode's controls: start, who's speaking, mute, stop the
                            expert, end
    desk/LexiconPane.tsx    the role's lexicon; which terms came up, and where
    desk/TopicsCovered.tsx  the outline at the foot of the lexicon; its links
    settings/               SettingsDialog (+ Appearance), AiSettings, VoiceSettings,
                            UsageSettings
  lib/
    types.ts                a conversation: role, opening topic and question, messages,
                            cost (text and voice), outline; VoicePrefs
    atlas.ts                the atlas; role search; random role and topic
    store.ts                useApp (what's open and happening, the voice session's
                            state and live turns), usePrefs
    starters.ts             Tell me about your work / a story: answers from data/
    conversations.ts        start / open / save (coalesced) / delete;
                            the transcript for copying
    settings.ts             settings and keys; the text model; voicePrefs; voiceReady
    tauri.ts                invoke / invokeStreaming: Tauri, or browserBackend.ts
    browserBackend.ts       localStorage and a scripted text expert
    viewport.ts             wide or narrow; the app sized to the visual viewport
    ai/prompts.ts           the expert's instructions; SPEAKING (added for voice); the
                            follow-ups
    ai/context.ts           a conversation → a text request; the topics asked so far
    ai/chat.ts              text mode: send, ask for a reply, stream it, stop
    ai/models.ts            text, Realtime and transcription models and prices
    ai/usage.ts             the usage log, by model and by day
    ai/outline.ts           Topics covered: the text model's outline, parsed and linked
    voice/session.ts        voice mode: start, end, type into it, mute, interrupt; the
                            Realtime events → an ordered transcript → messages; costs
    voice/transport.ts      the WebRTC connection (microphone, the expert's audio, the
                            "oai-events" data channel); the level meter; audioSession
    voice/instructions.ts   what a voice session is told: the expert, SPEAKING, the
                            conversation so far; transcription hints
    voice/speak.ts          Read aloud and voice samples, through Realtime; kept recordings
    voice/preview.ts        a scripted Realtime service for the browser preview
src-tauri/src/
  lib.rs                    every command
  state.rs, settings.rs, usage.rs, error.rs
  storage.rs                conversations/<id>.json + index.json
  voice.rs                  voice_connect: the WebRTC offer and session config to
                            OpenAI's /v1/realtime/calls with the key; the answer back
  ai/                       mod.rs, anthropic.rs, openai.rs, sse.rs, models.rs
```

## A text turn, end to end

1. `Composer` → `sendMessage(text)`, or a follow-up chip (its text, or the next topic's
   question with its `topicId`, so it isn't offered again).
2. `ai/context.ts` builds the request. The system prompt (`expertSystem`) is stable for
   the whole conversation: the persona, how to talk, the opening topic and question, and
   the role's other four topics. It is marked cacheable for Anthropic. The messages are
   the conversation, voice turns included as their transcript.
3. `ai_chat` streams `status`, `delta` and `done` events over a Tauri `Channel`.
4. On `done`, the reply is added to the conversation it was asked in (even if another is
   open by then), its cost to `costUsd`, and the request to the usage log. The stream is
   cleared after the reply is added, so there's no frame with neither.

## Voice mode

Voice runs on OpenAI's Realtime API, speech to speech: one model hears, decides when the
person has finished (semantic turn detection), and answers aloud. Anthropic offers no
voice API (no audio input, output or realtime session in the Claude API, November 2026),
so voice is OpenAI's and Claude answers in text mode. Nothing uses the device's speech
recognition or voices.

**Connecting** (`voice/transport.ts`, `src-tauri/src/voice.rs`). The web view opens the
microphone (`getUserMedia`, echo cancellation, noise suppression), creates an
`RTCPeerConnection` with the microphone track and an `oai-events` data channel, and makes
an offer. `voice_connect` posts the offer and the session's configuration as a multipart
form (`sdp`, `session`) to `POST https://api.openai.com/v1/realtime/calls` with the saved
key, and returns OpenAI's answer (OpenAI's "unified interface"; no ephemeral token, and
the key never reaches the web view). From then on the microphone, the expert's audio and
the events run directly between the web view and OpenAI.

**The session's configuration** (`voice/session.ts`, `startVoice`):

```js
{ type: "realtime", model, instructions, output_modalities: ["audio"],
  audio: { input:  { transcription: { model: transcribeModel, prompt: hints },
                     turn_detection: { type: "semantic_vad", eagerness },
                     noise_reduction: { type: "near_field" | "far_field" } | null },
           output: { voice } } }
```

`instructions` (`voice/instructions.ts`) is `expertSystem` plus `SPEAKING` (plain spoken
sentences, short turns, follow interruptions, read past misheard terms) plus the
conversation so far as a transcript (the newest 24,000 characters). A question still
waiting for its answer (a conversation begun by voice) is sent as the session's first
item (`conversation.item.create`, `input_text`, with an id the app chose) followed by
`response.create`, so the expert answers it aloud; that item is already in the
conversation, so its echo is skipped. The transcription `prompt` is the role, field and
topic titles, so the person's terms of art are spelled as the field spells them.

**The transcript.** The session reports each turn as an item in order
(`conversation.item.added`, or the beta `conversation.item.created`, with
`previous_item_id`), then its words: the person's from the transcription model
(`conversation.item.input_audio_transcription.delta` / `.completed` / `.failed`), often
after the expert has begun answering; the expert's as it speaks
(`response.output_audio_transcript.delta` / `.done`, and the beta `response.audio_*`
names). `session.ts` keeps the items in order and moves them into the conversation as
messages (`via: "voice"`, the expert's with the Realtime model's id) once they and every
turn before them are complete, so the conversation's order is the order things were
said. Until then they show under the conversation as live turns. A person's turn whose
transcript never arrives stops holding later turns back after 15 seconds; ending voice
moves everything said into the conversation.

**Typing during voice pauses it.** A question typed while a session is live ends the
session first (`endVoice`, which moves everything said into the conversation), then goes
to the text model, which answers in text. The two modes never answer the same turn. The
Voice panel then reads "Resume voice conversation" (it does whenever the conversation has
voice turns), and resuming starts a new session told the whole conversation. While voice
is on, the follow-up chips (text mode's) are hidden.

**Changing the voice.** OpenAI fixes a session's voice once it has produced audio
(`cannot_update_voice`), so `changeVoice` saves the new voice and, if a session is live,
ends it and starts another in the new voice, which carries on from the transcript.

**Who's speaking** comes from `input_audio_buffer.speech_started` / `speech_stopped`,
`response.created` / `response.done`, and `output_audio_buffer.started` / `stopped` (the
WebRTC playback events). Interrupting sends `response.cancel` and
`output_audio_buffer.clear`; mute disables the microphone track.

**Cost.** Each `response.done` carries the response's usage (audio and text tokens in,
cached, and out), priced by `realtimeCost`; each transcription's `usage` by
`transcribeCost`. Both are logged (Settings → Usage) and added to the conversation's
`voiceUsd`.

## Read aloud and voice samples

`lib/voice/speak.ts`. OpenAI's text-to-speech models (`gpt-4o-mini-tts`, `tts-1`) shut
down on 6 January 2027, and OpenAI points to the Realtime API, so a reading is a short
Realtime session in the chosen model and voice: `connectRealtime(…, { microphone: false
})` sends a silent track (from a `MediaStreamAudioDestinationNode`, so no permission is
asked), turn detection is off, the instructions are to read the user's text word for word
(`READER`, with `readingManner(role)`), and the text (Markdown stripped by `speakable`)
goes in as one item followed by `response.create`. The session closes on
`output_audio_buffer.stopped`. The incoming audio is recorded with `MediaRecorder` while
it plays and kept in memory, keyed by model, voice and text, so a replay is free until
the app closes. A reading's cost is logged as "read" and added to the conversation's
`voiceUsd`. Read aloud is off while a voice conversation is live. Samples
(Settings → Voice) are readings of `SAMPLE_TEXT` in each voice.

## Starters, the Lexicon, and Topics covered

- **Starters** (`lib/starters.ts`): "Tell me about your work" and "Tell me a story from
  your work" add the person's question and the answer from the role's file
  (`roleDetail` in `lib/atlas.ts`, a lazily imported `src/data/roles/<id>.json`), with
  `kind: "profile"` or `"story"`, so they are labelled (the story as invented) and each
  is offered until used. No model is asked. Pressed during voice, they pause it, as a
  typed question does. From then on they are part of the conversation: the text model
  reads them as the expert's earlier turns, and a voice session's transcript includes
  them.
- **Before a conversation** (`components/RoleReader.tsx`): the picker's opening has
  **Introduction**, **Anecdote** and **Lexicon** buttons under the role's name. Each
  shows the same file's profile, story or lexicon in the sheet (labelled as the starters
  are), and Back or Escape returns to the opening with the question as it was. Nothing
  is saved and no model is asked; the files ship in the app bundle, so this works
  offline and without keys.
- **Lexicon** (`components/desk/LexiconPane.tsx`): the role's 13 terms, specialist
  first. A term "came up" when a message contains it (or, for "Term (ABC)", either
  form) at a word start; the mark scrolls the conversation to that message
  (`focusMessage`, as Topics covered does).
- **Topics covered** (`lib/ai/outline.ts`, `components/desk/TopicsCovered.tsx`): the text
  model gets the conversation with each message numbered (each cut to 1,500 characters)
  and is asked for a nested Markdown list of 2 to 10 topics, each line starting with
  `[n]`, the message where it begins. `parseOutline` turns the lines into items linked to
  message ids (lines it can't place are left out). The outline is kept on the
  conversation (`outline`, with the message count it saw): made when the area is first
  opened, remade while it is open once two more messages are in, or on Refresh. Pressing
  an item sets `focusRequest`; the conversation scrolls the message into view and lights
  it (`.flash`). Its cost is logged as "outline" and added to `costUsd`.

**iOS specifics.**

- `NSMicrophoneUsageDescription` is in `src-tauri/Info.ios.plist`.
- WKWebView asks its UI delegate before granting `getUserMedia`. wry's delegate
  (`WryWebViewUIDelegate`, wry 0.57) grants when no permission handler is set, so only
  the system prompt appears. Tauri's `Builder::on_permission_request` can take over if
  that ever needs to change.
- wry sets `mediaTypesRequiringUserActionForPlayback` to none, so the expert's audio
  plays without another tap. `navigator.audioSession.type` (WebKit, iOS 16.4+) is set to
  `play-and-record` for the session and back to `auto` after.

## Storage

The app's data folder holds `settings.json` (keys, the text model, voice settings),
`usage.json` (the newest 5,000 requests: when, which use, model, tokens, cost; nothing
that was said) and `conversations/<id>.json` with
`conversations/index.json`. Ids are checked before they become paths; writes go through
a temp file and a rename; saves are coalesced (0.7 s) and flushed when another
conversation opens or the app is put away. Device preferences (theme, text sizes, the
desk's width, whether the follow-ups show) are in localStorage (`sliding-doors-prefs`).

## Browser preview

`npm run dev` runs the interface against `lib/browserBackend.ts` (localStorage for
conversations and settings, a scripted text expert that reads the role from the system
prompt) and, for voice, `lib/voice/preview.ts`: a scripted Realtime service that plays the
server's side of the events. It hears one scripted turn a few seconds after starting,
reports that turn's transcript after the expert has begun answering (as the real service
often does, which exercises the ordering), and, for a reading, reads back the text it was
given (silently). The scripted text expert also writes a scripted outline for Topics
covered. With
Chromium's fake media flags (`--use-fake-ui-for-media-stream
--use-fake-device-for-media-stream`) the microphone and its level meter work too.

## Checks

- `npm run build`: line limit, `tsc`, Vite build.
- The Rust core, for the iOS target, from `src-tauri` (Nudge's recipe; checks the Rust,
  not the link):

  ```sh
  DOCS_RS=1 SDKROOT=<dir> CC_aarch64_apple_ios=clang cargo check --target aarch64-apple-ios
  ```

  `<dir>/usr/include` holds stub `TargetConditionals.h`, `assert.h` and `string.h`, so
  `ring`'s C compiles without Apple's SDK.

## Not yet done

- **Not yet run on a device, and not yet run against OpenAI.** It was built and checked
  as above, and the browser preview was driven through the whole flow (new conversation,
  text turns, a voice conversation begun by voice and one begun from text, typing into
  voice, ending it and returning to text, starters, lexicon) at iPhone and iPad sizes. The Realtime
  connection (`voice_connect`, WebRTC inside Tauri's WKWebView, the event names above)
  is written from OpenAI's documentation and is the first thing to try with a key on an
  iPhone.
- **`tauri ios dev` serves the page over http from the Mac's address**, which WebKit may
  not treat as a secure context; if `navigator.mediaDevices` is missing there, test voice
  with a build (`npm run ios:build`, or Run in Xcode), which loads the page from the app.
- **Where iOS plays the expert's voice** during a call-style audio session (speaker or
  earpiece) needs checking on a device.
- **When the person interrupts**, the expert's transcript can include words it hadn't
  yet said. Ending or reconnecting a session while the expert is mid-answer keeps the
  words so far, but that response's cost isn't reported, so it isn't counted.
- **Read aloud and samples over Realtime** rely on the model reading text verbatim when
  told to; check on a device that it doesn't add or answer. Their recordings are kept in
  memory only.
- **The lexicon's specialist definitions**: in `data/professional_lexicon_150.json`,
  691 of the 750 specialist entries share one templated definition ("The connected
  methods for understanding … in professional work…"); they are shown as given.
- **OpenAI's GPT-Live** (`gpt-live-1.1`, `POST /v1/live/sessions`) is a newer voice layer
  that holds the conversation full duplex and hands reasoning to a separate backend
  model: one OpenAI runs (`delegation.type: "responses"`), or one the app runs
  (`"client"`), which could be Claude. It could replace or sit beside Realtime as a
  second voice option; it isn't built.
- The iPad hardware-keyboard hand-off from Nudge's `ios.rs` is not carried over; with a
  Magic Keyboard, tap into the composer once before typing.
