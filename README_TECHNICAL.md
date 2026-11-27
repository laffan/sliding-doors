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
- Frontend: React 18, TypeScript, Vite, zustand. Notes: CodeMirror 6.
- Rust core: reqwest (rustls with webpki roots, as Nudge uses, because iOS has no
  enumerable trust store), with `multipart` for audio uploads.
- No on-device language model (Nudge's llama.cpp engine is left out): the expert needs
  a frontier model to be worth talking to.

## What came from Nudge

| Nudge | Here |
|---|---|
| `src-tauri/src/ai/` (Anthropic and OpenAI streaming, SSE, model lists) | the same, minus `local.rs`; `ChatRequest` takes an `effort` override |
| `settings.rs`, `usage.rs`, `error.rs`, `state.rs` | the same shape; settings hold `uses`, `voice`, the keys and `effort` |
| `storage.rs` (documents) | conversations, with the list's index |
| `lib/documents.ts` (coalesced saves) | `lib/conversations.ts` |
| `lib/ai/chat.ts`, `models.ts`, `usage.ts` | the same flow; usage also logs speech |
| `components/chat/ChatPanel`, `MessageBubble`, the composer | the conversation, with follow-ups, read aloud and save to notes |
| `DocumentPane` (the editor column) | the desk: Talk and Notes |
| Settings → AI (Authentication, Uses, Usage) | Settings → AI, Voice, Usage, Appearance |
| `tokens.css`, the iA Writer Quattro face, `Resizer`, icons | the same |

Left out: sources, PDFs, Zotero, reviews, Suggest placement, Hush's editor shortcuts and
writing modes, the on-device model, and `ios.rs` (the iPad's hidden status bar and the
hardware-keyboard hand-off; this app keeps the status bar, as an iPhone app should).

## Source map

```
data/                       the question atlas: the Markdown and the workbook it came from
scripts/build-atlas.mjs     data/*.md → src/data/atlas.json (npm run atlas)
src/
  App.tsx                   narrow (one screen at a time) or wide (list | conversation | desk)
  main.tsx                  bootstrap; iOS class; the visual-viewport tracking
  data/atlas.json           30 fields → 150 roles → 5 topics (id, title, question)
  components/
    ConversationList.tsx    the home screen / sidebar; Surprise me
    Picker.tsx              new conversation: who (search, browse by field, random), then
                            the opening (one question at random, Another, Reword, Begin)
    chat/ChatPanel.tsx      head and menu, the opening card, messages, follow-ups; the
                            wide and narrow arrangements
    chat/MessageBubble.tsx  a message; the expert's tools (read aloud, save, copy)
    chat/Composer.tsx       typing, with dictation
    desk/Desk.tsx           the desk column (wide) and the dock with its tabs (narrow)
    desk/TalkPanel.tsx      Talk's button, state, hands-free, what's missing
    desk/NotesPane.tsx      the notes editor, dictation into it
    settings/               SettingsDialog (+ Appearance), AiSettings, VoiceSettings,
                            UsageSettings
  editor/notes.ts           CodeMirror for the notes; syncing saved passages in
  lib/
    types.ts                a conversation: role, opening topic and question, messages,
                            notes, cost (chat and speech); VoicePrefs
    atlas.ts                the atlas; role search; random role and topic
    store.ts                useApp (what's open and happening, Talk's state), usePrefs
    conversations.ts        start / open / save (coalesced) / delete; append to notes;
                            the transcript for copying
    settings.ts             settings and keys; the expert's model; voicePrefs (defaults,
                            and the device when there's no OpenAI key)
    tauri.ts                invoke / invokeStreaming: Tauri, or browserBackend.ts
    browserBackend.ts       localStorage, a scripted expert and transcriber
    viewport.ts             wide or narrow; the app sized to the visual viewport
    ai/prompts.ts           the expert's instructions; the spoken-turn note; the voice's
                            manner; the follow-ups
    ai/context.ts           a conversation → a request; the topics asked so far
    ai/chat.ts              send, ask for a reply, stream it (to Talk too), stop
    ai/models.ts            chat and speech models and prices
    ai/usage.ts             the usage log, by model and by day
    voice/recorder.ts       getUserMedia + MediaRecorder; level; pause detection;
                            navigator.audioSession
    voice/device.ts         Web Speech recognition and speechSynthesis
    voice/listen.ts         one turn of hearing, OpenAI or device; transcription hints
    voice/speaker.ts        streaming speech: sentence chunks, synthesized ahead, played
                            in order
    voice/talk.ts           Talk's loop; reading one reply aloud
    voice/dictate.ts        useDictation, for the composer and the notes
src-tauri/src/
  lib.rs                    every command
  state.rs, settings.rs, usage.rs, error.rs
  storage.rs                conversations/<id>.json + index.json
  voice.rs                  OpenAI transcription (multipart) and speech (MP3)
  ai/                       mod.rs, anthropic.rs, openai.rs, sse.rs, models.rs
```

## A turn, end to end

1. **Typed:** `Composer` → `sendMessage(text)`. **Spoken:** `talk.ts` →
   `listen()` → `sendMessage(text, { spoken: true, onText })`. **A follow-up:** the chip's
   text, or the next topic's question with its `topicId` (so it isn't offered again).
2. `ai/context.ts` builds the request. The system prompt (`expertSystem`) is stable for
   the whole conversation: the persona, how to talk, the opening topic and question, and
   the role's other four topics. It is marked cacheable for Anthropic. The messages are
   the conversation; a spoken turn has `SPOKEN_TURN` appended to its last message (plain
   spoken prose, 60–150 words, read past misheard words), so the cached head is untouched.
3. `ai_chat` streams `status`, `delta` and `done` events over a Tauri `Channel`. Spoken
   turns pass `effort: "low"` when Settings → Voice → Quicker spoken replies is on.
4. On `done`, the reply is added to the conversation it was asked in (even if another is
   open by then), its cost to `costUsd`, and the request to the usage log. The stream is
   cleared after the reply is added, so there's no frame with neither.

## Voice

**Listening** (`voice/listen.ts`):

- *OpenAI:* `recorder.ts` opens the microphone (`getUserMedia`, echo cancellation, noise
  suppression), records with `MediaRecorder` (AAC/MP4 on iOS, Opus/WebM in Chromium) and
  measures the level every 50 ms. In Talk a turn ends after 1.3 s of quiet following
  speech, or after 9 s with no speech, or at 90 s. The bytes go to `voice_transcribe` as
  the raw request body with the details in an `x-meta` header (percent-encoded JSON), and
  on to `/v1/audio/transcriptions` with the role, field and topic titles as the `prompt`,
  which is what gets terms of art spelled right. Cost: minutes × the model's rate.
- *Device:* the Web Speech API (`webkitSpeechRecognition`), with interim results shown as
  they come. Talk runs it non-continuous, so it ends at the first pause.

The microphone is opened per turn and closed after it. While iOS has it open, audio is
routed as a call and playback is quieter, so the speaker doesn't compete with an open
microphone. `navigator.audioSession.type` (WebKit, iOS 16.4+) is set to
`play-and-record` while recording and `playback` while speaking.

**Speaking** (`voice/speaker.ts`): the reply's deltas are cut at sentence ends (the
first chunk as soon as there's a sentence of 24+ characters, later ones at 180+), Markdown
is stripped, and each chunk is sent to `voice_speak` as soon as it is complete, so
synthesis runs ahead of playback. Chunks play in order through one `HTMLAudioElement`.
`gpt-4o-mini-tts` gets `speakingManner(role)` as its instructions. If OpenAI speech fails,
the rest of the reply is said with a system voice (`speechSynthesis`), with a toast. Cost:
characters spoken, priced as in `models.ts`.

**Talk** (`voice/talk.ts`): listening → transcribing → thinking → speaking → listening.
The one button starts a turn, ends it early, or interrupts (stops the stream, which keeps
what arrived with " …", and stops the audio, then listens again). Without hands-free it
waits for a tap after each reply. It ends when the conversation changes or the person
presses End talk; a reply already streaming then arrives as text.

**Dictation** (`voice/dictate.ts`): the same hearing without pause detection; a second
tap stops it, and the text goes in at the caret (composer or notes).

**iOS specifics.**

- `NSMicrophoneUsageDescription` and `NSSpeechRecognitionUsageDescription` are in
  `src-tauri/Info.ios.plist`.
- WKWebView asks its UI delegate before granting `getUserMedia`. wry's delegate
  (`WryWebViewUIDelegate`, wry 0.57) grants when no permission handler is set, so only
  the system prompt appears. Tauri's `Builder::on_permission_request` can take over if
  that ever needs to change.
- wry sets `mediaTypesRequiringUserActionForPlayback` to none, so the speaker can play
  without a fresh tap per chunk.

## Storage

The app's data folder holds `settings.json` (keys, the expert's model, voice settings),
`usage.json` (the newest 5,000 requests: when, which use, model, tokens or seconds or
characters, cost; nothing that was said) and `conversations/<id>.json` with
`conversations/index.json`. Ids are checked before they become paths; writes go through
a temp file and a rename; saves are coalesced (0.7 s) and flushed when another
conversation opens or the app is put away. Device preferences (theme, text sizes, the
desk's width, whether the follow-ups show) are in localStorage (`sliding-doors-prefs`).

## Browser preview

`npm run dev` runs the interface against `lib/browserBackend.ts`: localStorage for
conversations and settings, a scripted expert (it reads the role from the system prompt,
and answers shorter, without Markdown, on spoken turns), and a scripted transcriber.
`voice_speak` has no stand-in, so speech falls back to the browser's voices. With
Chromium's fake media flags (`--use-fake-ui-for-media-stream
--use-fake-device-for-media-stream`) the whole Talk loop runs.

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

- **Not yet run on a device.** It was built and checked as above, and the browser
  preview was driven through the whole flow (new conversation, typed and spoken turns,
  dictation, notes) at iPhone and iPad sizes. Microphone capture, `MediaRecorder` and
  audio playback inside Tauri's WKWebView are the parts to verify on an iPhone first.
- **`tauri ios dev` serves the page over http from the Mac's address**, which WebKit may
  not treat as a secure context; if `navigator.mediaDevices` is missing there, test voice
  with a build (`npm run ios:build`, or Run in Xcode), which loads the page from the app.
- **Device speech recognition inside WKWebView** varies by iOS version. Settings → Voice
  disables the choice where it isn't offered, and Talk says so.
- **Speech-to-speech.** A realtime mode (OpenAI `gpt-realtime-2.1-mini`, Google's Gemini
  Live) would be a third hearing-and-speaking service: the web view connects over WebRTC
  or a WebSocket with a short-lived token minted by the Rust core (the key stays there),
  `expertSystem` becomes its instructions, and its transcripts are appended to the
  conversation as messages. Lower latency and true barge-in, but the expert is then the
  voice model.
- **A third-party list says `gpt-4o-mini-tts` and `gpt-4o-mini-transcribe` retire in
  early 2027** (not confirmed on OpenAI's deprecations page). The model ids are settings,
  so a successor can be added to `models.ts` without other changes.
- The iPad hardware-keyboard hand-off from Nudge's `ios.rs` is not carried over; with a
  Magic Keyboard, tap into the composer once before typing.
