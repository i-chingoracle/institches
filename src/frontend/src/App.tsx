import ErrorBoundary from "@/components/ErrorBoundary";
import { router } from "@/routes";
import { RouterProvider } from "@tanstack/react-router";

export default function App() {
  return (
    <ErrorBoundary>
      <RouterProvider router={router} />
    </ErrorBoundary>
  );
}
