import { InternetIdentityProvider } from "@caffeineai/core-infrastructure";
import * as coreInfrastructure from "@caffeineai/core-infrastructure";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AlertTriangle, RotateCw } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

BigInt.prototype.toJSON = function () {
  return this.toString();
};

declare global {
  interface BigInt {
    toJSON(): string;
  }
}

const queryClient = new QueryClient();

// The app is served from several addresses (the preview URL, the live
// caffeine.xyz address, and the custom domain). Internet Identity derives a
// different principal per derivation origin, so resolving the origin from
// window.location.origin would give the owner a different identity on each
// address. Pin one canonical derivation origin instead, so every address
// resolves to the same identity. The other addresses stay in the
// alternative-origins allowlist so sign-in still works from them.
const CANONICAL_DERIVATION_ORIGIN = "https://institches.life";

// Every address that is listed in public/.well-known/ii-alternative-origins.
// Internet Identity only accepts a derivationOrigin when the requesting origin
// is present in that origin's allowlist, so the pinned origin may only be used
// from these addresses.
const ALLOWLISTED_ORIGINS = new Set([
  "https://institches.life",
  "https://institches-l7g.caffeine.xyz",
  "https://qligh-2yaaa-aaaam-qjgma-cai.icp0.io",
  "https://olympic-yellow-kd2-draft.caffeine.xyz",
]);

// Addresses that may pin the canonical derivation origin. The preview/draft
// address is deliberately excluded: it is served from a different origin than
// the canonical one, so Internet Identity rejects the pinned origin as an
// "Unverified origin" at sign-in time. The draft therefore falls back to the
// requesting origin (its own address), which Internet Identity accepts because
// the draft is present in the served allowlist. The three live addresses keep
// pinning so the owner resolves to one identity across them.
const PINNING_ORIGINS = new Set([
  "https://institches.life",
  "https://institches-l7g.caffeine.xyz",
  "https://qligh-2yaaa-aaaam-qjgma-cai.icp0.io",
]);

// Resolve the derivation origin for the address the app is currently served
// from. On a pinning address, pin the canonical origin so every served address
// resolves to one identity. On any other address (the preview/draft address,
// localhost, 127.0.0.1, *.localhost, or an origin not in the allowlist) return
// undefined so Internet Identity falls back to the requesting origin itself and
// sign-in still works.
function resolveDerivationOrigin(origin: string): string | undefined {
  // Only pin from an address that is both allowlisted and a pinning address, so
  // the pinned origin can never be sent from an origin Internet Identity would
  // reject as unverified.
  if (!ALLOWLISTED_ORIGINS.has(origin) || !PINNING_ORIGINS.has(origin)) {
    return undefined;
  }
  return CANONICAL_DERIVATION_ORIGIN;
}

/**
 * Recoverable screen shown when the runtime configuration cannot be loaded.
 * Without it a failed `env.json` fetch leaves the app rendering an empty shell
 * with no explanation. The retry re-attempts the config load; reload is the
 * fallback when the failure persists.
 */
function BootstrapErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      data-ocid="bootstrap.error_state"
      className="flex min-h-screen flex-col items-center justify-center bg-background px-6 py-16 text-center"
    >
      <span className="flex size-14 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <AlertTriangle className="size-7" />
      </span>
      <h1 className="mt-5 font-display text-2xl font-semibold text-foreground">
        We couldn't start the app
      </h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        The app couldn't load its configuration. Check your connection and try
        again, or reload the page.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          data-ocid="bootstrap.retry_button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <RotateCw className="size-4" />
          Try again
        </button>
        <button
          type="button"
          data-ocid="bootstrap.reload_button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center gap-2 rounded-full border border-input px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-accent/10"
        >
          Reload app
        </button>
      </div>
    </div>
  );
}

/**
 * Pre-flight the runtime config before mounting the app. `loadConfig()` fetches
 * `env.json` and throws when the backend canister id is unavailable; the
 * Internet Identity provider and the actor both depend on it. Catching that
 * failure here turns a blank panel into a visible, recoverable state.
 *
 * The loader is resolved defensively: test harnesses mock
 * `@caffeineai/core-infrastructure` with only the provider, so a missing
 * `loadConfig` must not break the bootstrap — the app renders normally and the
 * provider's own initialization reports any real failure.
 */
function BootstrapGate({ children }: { children: ReactNode }) {
  const [failed, setFailed] = useState(false);

  // Resolve the loader defensively. Test harnesses mock
  // `@caffeineai/core-infrastructure` with only the provider, and Vitest's
  // module mock throws on any access to an undefined export, so the property
  // read itself must be guarded.
  const loadConfig = useCallback((): (() => Promise<unknown>) | undefined => {
    try {
      return (coreInfrastructure as { loadConfig?: () => Promise<unknown> })
        .loadConfig;
    } catch {
      return undefined;
    }
  }, []);

  const runLoad = useCallback(() => {
    const load = loadConfig();
    if (typeof load !== "function") return;
    load().catch(() => setFailed(true));
  }, [loadConfig]);

  useEffect(() => {
    runLoad();
  }, [runLoad]);

  const handleRetry = useCallback(() => {
    setFailed(false);
    runLoad();
  }, [runLoad]);

  if (failed) {
    return <BootstrapErrorState onRetry={handleRetry} />;
  }

  return <>{children}</>;
}

function Root() {
  const derivationOrigin = resolveDerivationOrigin(window.location.origin);

  return (
    <QueryClientProvider client={queryClient}>
      <BootstrapGate>
        <InternetIdentityProvider
          createOptions={derivationOrigin ? { derivationOrigin } : undefined}
        >
          <App />
        </InternetIdentityProvider>
      </BootstrapGate>
    </QueryClientProvider>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(<Root />);
