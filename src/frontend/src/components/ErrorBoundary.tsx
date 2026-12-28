import { Button } from "@/components/ui/button";
import { AlertTriangle, RotateCw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Global error boundary. Catches any render error thrown by a descendant (e.g.
 * a malformed post URL or a bad route param) and shows a recoverable error
 * screen instead of blanking the whole app. The retry action resets the
 * boundary so the subtree re-renders; a full reload is offered as a fallback
 * when the error persists.
 */
export default class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Surface the render error to the console for diagnostics without
    // blanking the UI. The boundary itself renders the recovery screen.
    console.error("Uncaught render error:", error, info.componentStack);
  }

  private handleRetry = () => {
    this.setState({ hasError: false });
  };

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          data-ocid="error_boundary"
          className="flex min-h-screen flex-col items-center justify-center bg-background px-6 py-16 text-center"
        >
          <span className="flex size-14 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="size-7" />
          </span>
          <h1 className="mt-5 font-display text-2xl font-semibold text-foreground">
            Something went wrong
          </h1>
          <p className="mt-2 max-w-md text-sm text-muted-foreground">
            This page hit an unexpected error. Try again, or reload the app to
            get back to where you were.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button
              type="button"
              data-ocid="error_boundary.retry_button"
              onClick={this.handleRetry}
              className="rounded-full bg-primary text-primary-foreground"
            >
              <RotateCw className="size-4" />
              Try again
            </Button>
            <Button
              type="button"
              variant="outline"
              data-ocid="error_boundary.reload_button"
              onClick={this.handleReload}
              className="rounded-full"
            >
              Reload app
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
