import { useEffect, useState } from "react";
import { Download } from "lucide-react";

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallApp() {
  const [installed, setInstalled] = useState(false);
  const [ready, setReady] = useState(false);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    setInstalled(window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    setReady(true);
    const capture = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const complete = () => {
      setInstalled(true);
      setPrompt(null);
      setHelp(false);
    };
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", complete);
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", complete);
    };
  }, []);

  if (!ready || installed) return null;

  async function install() {
    if (prompt) {
      const event = prompt;
      setPrompt(null);
      try {
        await event.prompt();
        const result = await event.userChoice;
        if (result.outcome === "accepted") setInstalled(true);
      } catch {
        setHelp(true);
      }
    } else {
      setHelp((value) => !value);
    }
  }

  return (
    <div className="mt-4">
      <button type="button" onClick={() => void install()} aria-expanded={!prompt ? help : undefined}
        className="inline-flex items-center gap-2 rounded-md border border-primary/30 px-3 py-2 text-sm font-medium text-primary hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary">
        <Download className="size-4" aria-hidden="true" /> Install Nimra app
      </button>
      {help && <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        On Android or desktop, open your browser menu and choose Install app or Add to Home screen.
        On iPhone, open in Safari, tap Share, then Add to Home Screen.
      </p>}
    </div>
  );
}
