import { useEffect, useState } from "react";
import { Download, EllipsisVertical, Smartphone, ArrowRight } from "lucide-react";

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const steps = [
  { icon: EllipsisVertical, title: "Open your browser menu", text: "In Chrome on Android, tap the three dots (⋮)." },
  { icon: Download, title: "Choose Install app", text: "Or choose Add to Home screen, then confirm." },
  { icon: Smartphone, title: "Open Nimra anytime", text: "Tap the Nimra icon on your home screen." },
];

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
    <section id="install-app" aria-labelledby="install-app-title" className="home-section-reveal mx-auto mt-12 max-w-7xl scroll-mt-24 px-4 md:mt-16">
      <div className="grid gap-6 rounded-2xl border border-gold/30 bg-gold-soft/35 p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] md:p-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Nimra on the go</p>
          <h2 id="install-app-title" className="mt-2 text-2xl font-semibold tracking-tight text-primary md:text-3xl">Your property journey, one tap away.</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Keep Nimra on your phone’s home screen. Find or manage properties, check visits and access your account without looking for the website again.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">Same account. Same website. No Play Store download needed. Internet connection required.</p>
          {ready && (installed ? <p className="mt-4 font-medium text-primary">You have Nimra open as an app.</p> :
            <button type="button" onClick={() => void install()} aria-expanded={!prompt ? help : undefined}
              className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2">
              <Download className="size-4" aria-hidden="true" /> Install Nimra app <ArrowRight className="size-4" aria-hidden="true" />
            </button>)}
          {help && <p role="status" className="mt-2 text-sm text-muted-foreground">
            On Android or desktop, use your browser’s Install app or Add to Home screen option.
            On iPhone, open in Safari, tap Share, then Add to Home Screen.
          </p>}
        </div>
        <div className="grid gap-3 sm:grid-cols-3 md:items-stretch">
          {steps.map((step, index) => (
            <div key={step.title} className="flex gap-3 rounded-xl border border-gold/25 bg-card p-4 sm:flex-col">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-gold-soft text-primary"><step.icon className="size-5" aria-hidden="true" /></div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Step {index + 1}</p>
                <h3 className="mt-1 text-sm font-semibold text-primary">{step.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{step.text}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="md:col-span-2 text-xs text-muted-foreground">Using an iPhone? In Safari, tap Share, then Add to Home Screen.</p>
      </div>
    </section>
  );
}
