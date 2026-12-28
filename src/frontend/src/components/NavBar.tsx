import CategoryList from "@/components/CategorySidebar";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { deriveDefaultUsername, useAuth, useIsAdmin } from "@/hooks/useAuth";
import { useGetCallerUserProfile, useGetMyUnreadSummary } from "@/lib/api";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { useState } from "react";

export default function NavBar() {
  const navigate = useNavigate();
  const {
    identity,
    isAuthenticated,
    isInitializing,
    isLoggingIn,
    isLoginError,
    loginError,
    login,
    clear,
  } = useAuth();
  const { data: isAdmin } = useIsAdmin();
  const { data: profile } = useGetCallerUserProfile();
  const { data: unreadSummary } = useGetMyUnreadSummary(isAuthenticated);
  const hasUnread = (unreadSummary?.total ?? 0n) > 0n;
  // A signed-in caller with no profile yet lands on their own profile page
  // (keyed by the principal-derived default username) where the profile
  // creation form lives, instead of the feed.
  const profileHref = profile
    ? `/user/${profile.username}`
    : identity
      ? `/user/${deriveDefaultUsername(identity.getPrincipal().toString())}`
      : "/";
  const [query, setQuery] = useState("");
  const [mobileQuery, setMobileQuery] = useState("");
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [loginErrorDismissed, setLoginErrorDismissed] = useState(false);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate({ to: "/", search: { q: query } });
  };

  const handleMobileSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate({ to: "/", search: { q: mobileQuery } });
    setMobileSearchOpen(false);
  };

  const handleAuth = () => {
    if (!isAuthenticated) {
      login();
    }
  };

  const handleSignOut = () => {
    clear();
  };

  return (
    <header
      data-ocid="navbar"
      className="sticky top-0 z-40 border-b bg-card shadow-subtle"
    >
      <div className="container flex h-16 items-center gap-1.5 px-3 sm:gap-4 sm:px-8">
        <Sheet open={categoriesOpen} onOpenChange={setCategoriesOpen}>
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              data-ocid="navbar.categories_menu_button"
              className="rounded-full"
              aria-label="Browse categories"
            >
              <Menu className="size-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-80 gap-0 p-0">
            <SheetHeader className="border-b px-4 py-4">
              <SheetTitle className="font-display text-lg">
                Categories
              </SheetTitle>
            </SheetHeader>
            <div className="flex-1 overflow-y-auto p-3">
              <CategoryList onSelect={() => setCategoriesOpen(false)} />
            </div>
          </SheetContent>
        </Sheet>

        <Link
          to="/"
          data-ocid="navbar.logo"
          className="flex flex-col leading-none font-display text-lg font-bold text-foreground sm:text-2xl"
        >
          <span>In Stitches</span>
          <span className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground leading-tight">
            beta
          </span>
        </Link>

        <form
          onSubmit={handleSearch}
          className="relative ml-2 hidden flex-1 items-center sm:flex"
        >
          <Search className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
          <Input
            data-ocid="navbar.search_input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search posts…"
            className="rounded-full bg-background pl-9"
            aria-label="Search posts"
          />
        </form>

        <nav className="ml-auto flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            data-ocid="navbar.mobile_search_button"
            className="rounded-full sm:hidden"
            aria-label="Search posts"
            aria-expanded={mobileSearchOpen}
            onClick={() => setMobileSearchOpen((open) => !open)}
          >
            <Search className="size-5" />
          </Button>

          <Button
            asChild
            variant="ghost"
            data-ocid="navbar.ribtickler_link"
            className="hidden rounded-full sm:inline-flex"
          >
            <Link to="/ribtickler">Rib Ticklers</Link>
          </Button>

          <Button
            asChild
            variant="ghost"
            data-ocid="navbar.about_link"
            className="hidden rounded-full sm:inline-flex"
          >
            <Link to="/about">About</Link>
          </Button>

          {isAuthenticated ? (
            <Button
              asChild
              variant="ghost"
              data-ocid="navbar.messages_link"
              className="hidden rounded-full sm:inline-flex"
            >
              <Link to="/messages" search={{ to: "" }}>
                <span className="relative inline-flex items-center">
                  <MessageSquare className="size-4" />
                  {hasUnread ? (
                    <span
                      data-ocid="navbar.messages_unread_dot"
                      aria-hidden="true"
                      className="absolute -right-1.5 -top-1.5 size-2.5 rounded-full bg-destructive ring-2 ring-card"
                    />
                  ) : null}
                </span>
                Messages
                {hasUnread ? (
                  <span className="sr-only">unread messages</span>
                ) : null}
              </Link>
            </Button>
          ) : null}

          {isAdmin ? (
            <Button
              asChild
              variant="ghost"
              data-ocid="navbar.admin_link"
              className="rounded-full"
            >
              <Link to="/admin">
                <ShieldCheck className="size-4" />
                Admin
              </Link>
            </Button>
          ) : null}

          <Button
            asChild
            data-ocid="navbar.create_post_button"
            className="rounded-full bg-primary text-primary-foreground"
          >
            <Link to="/create-post">
              <Plus className="size-4" />
              <span className="hidden sm:inline">Create Post</span>
            </Link>
          </Button>

          {isAuthenticated ? (
            <>
              <Button
                asChild
                variant="ghost"
                size="icon"
                data-ocid="navbar.profile_link"
                className="rounded-full"
                aria-label="Your profile"
              >
                <Link to={profileHref}>
                  <Avatar className="size-8">
                    {profile?.avatar ? (
                      <AvatarImage
                        src={profile.avatar.getDirectURL()}
                        alt={`${profile.username}'s avatar`}
                      />
                    ) : null}
                    <AvatarFallback className="bg-accent text-accent-foreground">
                      {(profile?.username ?? "U").slice(0, 1).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                data-ocid="navbar.sign_out_button"
                className="rounded-full"
                aria-label="Sign out"
                onClick={handleSignOut}
              >
                <LogOut className="size-4" />
              </Button>
            </>
          ) : (
            <Button
              variant="secondary"
              data-ocid="navbar.login_button"
              className="rounded-full"
              onClick={handleAuth}
              disabled={isInitializing || isLoggingIn}
            >
              <LogIn className="size-4" />
              {isInitializing ? "Loading…" : "Login"}
            </Button>
          )}
        </nav>
      </div>

      {isLoginError && !loginErrorDismissed && (
        <div
          data-ocid="navbar.login_error"
          role="alert"
          className="flex items-center gap-3 border-t bg-destructive/10 px-safe py-3"
        >
          <AlertCircle className="size-5 shrink-0 text-destructive" />
          <p className="min-w-0 flex-1 text-sm text-foreground">
            {loginError?.message
              ? `Sign-in failed: ${loginError.message}`
              : "Sign-in was cancelled or timed out. Please try again."}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-ocid="navbar.login_error_dismiss"
            className="rounded-full"
            aria-label="Dismiss sign-in error"
            onClick={() => setLoginErrorDismissed(true)}
          >
            <X className="size-4" />
          </Button>
        </div>
      )}

      {mobileSearchOpen && (
        <div className="search-expand search-expand-open border-t bg-card px-safe py-3">
          <form
            onSubmit={handleMobileSearch}
            className="relative flex items-center"
          >
            <Search className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
            <Input
              data-ocid="navbar.mobile_search_input"
              value={mobileQuery}
              onChange={(e) => setMobileQuery(e.target.value)}
              placeholder="Search posts…"
              className="rounded-full bg-background pl-9 pr-20"
              aria-label="Search posts"
              autoFocus
            />
            <Button
              type="submit"
              size="sm"
              data-ocid="navbar.mobile_search_submit"
              className="absolute right-1 rounded-full bg-primary text-primary-foreground"
            >
              Search
            </Button>
          </form>
        </div>
      )}
    </header>
  );
}
