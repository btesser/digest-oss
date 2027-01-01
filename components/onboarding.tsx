"use client";

import { useState } from "react";
import { ArrowRight, Check, Clipboard, Leaf, ShieldCheck } from "lucide-react";
import "./onboarding.css";

export function Welcome({
  zone,
  settings,
  connect,
}: {
  zone: string;
  settings: () => void;
  connect: () => void;
}) {
  return (
    <section className="card welcome-journal" aria-label="Get started">
      <div className="welcome-icon">
        <Leaf size={22} />
      </div>
      <div>
        <h2>Start with one entry</h2>
        <p>
          Choose a journal button below. You can save a note without a photo or a connected account. Your
          journal groups entries by day in <strong>{zone}</strong>.
        </p>
        <div className="welcome-actions">
          <button onClick={settings}>
            Set up your routine <ArrowRight size={14} />
          </button>
          <button onClick={connect}>
            Explore connections <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </section>
  );
}

const options = [
  ["throne", "Throne", "Import completed sessions with your personal API token."],
  ["totem", "WHOOP via Totem", "Read recent measurements from your existing local Totem container."],
  ["weather", "Weather and air quality", "Send approximate coordinates to Open-Meteo."],
  ["pollen", "Pollen history", "Choose a supported Pollen Monitor city."],
  ["allergens", "Neighborhood forecasts", "Use a supported Airmine pollen page."],
  ["products", "Product details", "Look up branded food names on Open Food Facts."],
  [
    "ai",
    "AI photo review",
    "Send selected photos and journal context to the OpenAI API on request. Usage may cost money.",
  ],
  [
    "codex",
    "Codex photo review",
    "Use the signed-in Codex CLI on this computer. Review sends context to the model.",
  ],
  [
    "mcp",
    "Assistant access",
    "Allow a trusted MCP client to read photos and journal data and save entries.",
  ],
  [
    "foodmarble",
    "FoodMarble",
    "Generate a key for a compatible sender. You can also import a file without a key.",
  ],
  ["govee", "Govee thermometer", "Use a Govee developer key to read one cloud thermometer."],
  ["levoit", "Levoit purifier", "Read one purifier using a VeSync login stored on the host."],
  ["air", "Indoor sensor bridge", "Generate a key for your Govee or Levoit sender."],
] as const;

export function ConnectionSetup({ enabled }: { enabled: string[] }) {
  const [name, setName] = useState<string>("throne");
  const [copy, setCopy] = useState("");
  const active = enabled.includes(name);
  const command = "npm run " + (active ? "disconnect" : "connect") + " -- " + name;
  return (
    <section className="card welcome-journal connect-setup" aria-label="Configure connections">
      <div className="welcome-icon">
        <ShieldCheck size={22} />
      </div>
      <div>
        <h2>{enabled.length ? "Manage optional connections" : "Your journal works on its own"}</h2>
        <p>
          Choose a service, then run the command in the Digest folder on the host computer. Restart Digest
          to apply changes.
        </p>
        <label>
          Service
          <select
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setCopy("");
            }}
          >
            {options.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
                {enabled.includes(id) ? " · enabled" : ""}
              </option>
            ))}
          </select>
        </label>
        <p>
          {active
            ? "Disconnecting stops future access. Saved records stay in your journal."
            : options.find(([id]) => id === name)?.[2]}
        </p>
        <div className="setup-command">
          <code>{command}</code>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(command);
                setCopy("Copied");
              } catch {
                setCopy("Select text to copy");
              }
            }}
          >
            {copy === "Copied" ? <Check size={15} /> : <Clipboard size={15} />} {copy || "Copy"}
          </button>
        </div>
        <p>
          For file imports, see <strong>docs/connections.md</strong>. Run <code>npm run doctor</code> to
          check this installation.
        </p>
      </div>
    </section>
  );
}
