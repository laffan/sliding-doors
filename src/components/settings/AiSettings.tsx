// Settings → AI (Nudge's, after Snorkle's): connect each service with its
// own key (Save, Test, Remove; a saved key is never shown again), then
// choose which service and model plays the expert, and how much Claude
// deliberates. Every change applies as it's made.
import { useState } from "react";
import { ONLINE_MODELS } from "../../lib/ai/models";
import { choiceFor, patchSettings, providerLabel } from "../../lib/settings";
import { errorText, useApp } from "../../lib/store";
import { invoke } from "../../lib/tauri";
import type { KeyStatus, Provider } from "../../lib/types";

interface Listed {
  id: string;
  label: string;
}

const LIST_KEY = (p: Provider) => `sliding-doors-models.${p}`;

function listedModels(p: Provider): Listed[] {
  try {
    return JSON.parse(localStorage.getItem(LIST_KEY(p)) ?? "[]") as Listed[];
  } catch {
    return [];
  }
}

function ProviderBox({ p, onListed }: { p: Provider; onListed: () => void }) {
  const keys = useApp((s) => s.keys);
  const setKeys = useApp((s) => s.setKeys);
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState("");
  const on = keys[p];
  const n = listedModels(p).length;

  const test = async () => {
    setMsg("Testing…");
    try {
      const models = await invoke<Listed[]>("ai_list_models", { service: p, key: null });
      localStorage.setItem(LIST_KEY(p), JSON.stringify(models));
      onListed();
      setMsg(`Connected. ${models.length} model${models.length === 1 ? "" : "s"} available.`);
    } catch (e) {
      setMsg(errorText(e));
    }
  };
  const save = async () => {
    try {
      setKeys(await invoke<KeyStatus>("ai_set_key", { provider: p, key }));
      setKey("");
      setMsg("Saved. Testing…");
      await test();
    } catch (e) {
      setMsg(errorText(e));
    }
  };
  const remove = async () => {
    try {
      setKeys(await invoke<KeyStatus>("ai_delete_key", { provider: p }));
      setMsg("Key removed from this device.");
    } catch (e) {
      setMsg(errorText(e));
    }
  };

  return (
    <div className="ai-provider">
      <div className="ai-head">
        <span className="ai-title">{providerLabel(p)}</span>
        <span className="ai-state">{on ? (n ? `Key saved · ${n} models` : "Key saved") : "Not connected"}</span>
      </div>
      <div className="ai-row">
        <input
          type="password"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={on ? "Replace the saved key" : p === "anthropic" ? "Anthropic API key (sk-ant-…)" : "OpenAI API key (sk-…)"}
          aria-label={`${providerLabel(p)} API key`}
          onKeyDown={(e) => e.key === "Enter" && key.trim() && void save()}
        />
        <button className="btn small" disabled={!key.trim()} onClick={() => void save()}>
          Save
        </button>
      </div>
      <div className="ai-row">
        <button className="btn small" disabled={!on} onClick={() => void test()}>
          Test
        </button>
        <button className="btn small" disabled={!on} onClick={() => void remove()}>
          Remove
        </button>
      </div>
      {msg && (
        <div className="ai-msg" role="status">
          {msg}
        </div>
      )}
    </div>
  );
}

function ExpertModel() {
  const settings = useApp((s) => s.settings);
  const keys = useApp((s) => s.keys);
  if (!settings) return null;
  const services = (["anthropic", "openai"] as Provider[]).filter((p) => keys[p]);
  const choice = choiceFor(settings, keys);
  const modelsFor = (p: Provider): Listed[] => {
    const listed = listedModels(p);
    return listed.length ? listed : ONLINE_MODELS.filter((m) => m.provider === p).map((m) => ({ id: m.id, label: `${m.label} — ${m.blurb}` }));
  };
  const set = (provider: Provider, model: string) => void patchSettings({ uses: { ...settings.uses, chat: { provider, model } } });
  const current = services.includes(choice.provider) ? choice.provider : null;
  const models = current ? modelsFor(current) : [];
  return (
    <div className="ai-use">
      <div className="ai-use-label">
        <div className="ai-title">The expert in text</div>
        <div className="hint">The service and model that answer as the professional in text mode.</div>
      </div>
      <div className="ai-use-pickers">
        <select
          aria-label="Expert: service"
          disabled={!services.length}
          value={current ?? ""}
          onChange={(e) => {
            const p = e.target.value as Provider;
            set(p, modelsFor(p)[0]?.id ?? "");
          }}
        >
          {!services.length && <option value="">Connect a service above</option>}
          {services.map((p) => (
            <option key={p} value={p}>
              {providerLabel(p)}
            </option>
          ))}
        </select>
        <select aria-label="Expert: model" disabled={!current} value={choice.model} onChange={(e) => current && set(current, e.target.value)}>
          {current && !models.some((m) => m.id === choice.model) && <option value={choice.model}>{choice.model}</option>}
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label === m.id ? m.id : m.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export function AiSettings() {
  const settings = useApp((s) => s.settings);
  const [, rerender] = useState(0);
  if (!settings) return null;
  return (
    <>
      <p className="hint">
        Connect your own Anthropic or OpenAI account. Keys are kept in the app's settings on this device and never shown
        again. Requests go straight to the provider: each turn sends the expert's instructions and the conversation so far
        (not your notes).
      </p>
      <h3>Keys</h3>
      <ProviderBox p="anthropic" onListed={() => rerender((n) => n + 1)} />
      <ProviderBox p="openai" onListed={() => rerender((n) => n + 1)} />
      <p className="hint">An OpenAI key also enables voice conversations (OpenAI's Realtime API; Settings → Voice). Anthropic has no voice API.</p>
      <h3>Model</h3>
      <div className="ai-uses">
        <ExpertModel />
        <div className="ai-use">
          <div className="ai-use-label">
            <div className="ai-title">Claude's effort</div>
            <div className="hint">How much Claude deliberates before each reply.</div>
          </div>
          <div className="ai-use-pickers">
            <select value={settings.effort} onChange={(e) => void patchSettings({ effort: e.target.value as typeof settings.effort })}>
              <option value="low">Low — quickest replies</option>
              <option value="medium">Medium — Opus 5.5's default</option>
              <option value="high">High — more thought per turn</option>
            </select>
          </div>
        </div>
      </div>
    </>
  );
}
