import Layout from "@/components/Layout";
import AboutPage from "@/pages/AboutPage";
import AdminPage from "@/pages/AdminPage";
import CategoryPage from "@/pages/CategoryPage";
import CreatePostPage from "@/pages/CreatePostPage";
import HomePage from "@/pages/HomePage";
import MessagesPage from "@/pages/MessagesPage";
import PostDetailPage from "@/pages/PostDetailPage";
import RibTicklerPage from "@/pages/RibTicklerPage";
import TagPage from "@/pages/TagPage";
import UserProfilePage from "@/pages/UserProfilePage";
import { parseDraftSort, parseProfileSort, parseProfileTab } from "@/types";
import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";

const rootRoute = createRootRoute({
  component: () => (
    <Layout>
      <Outlet />
    </Layout>
  ),
});

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" ? search.q : "",
  }),
  component: HomePage,
});

const postRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/post/$id",
  component: PostDetailPage,
});

const userRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/user/$username",
  validateSearch: (search: Record<string, unknown>) => ({
    sort: parseProfileSort(search.sort),
    draftSort: parseDraftSort(search.draftSort),
    tab: parseProfileTab(search.tab),
  }),
  component: UserProfilePage,
});

const categoryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/category/$name",
  // Sub-category names are only unique among siblings, so the link carries the
  // parent it was opened from. The route path is unchanged; the parent travels
  // as an optional search param so two identically named sub-categories under
  // different parents each resolve to their own page.
  validateSearch: (search: Record<string, unknown>) => ({
    parent: typeof search.parent === "string" ? search.parent : "",
  }),
  component: CategoryPage,
});

const tagRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tag/$tagId",
  component: TagPage,
});

const createPostRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/create-post",
  component: CreatePostPage,
});

const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin",
  component: AdminPage,
});

const ribTicklerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/ribtickler",
  component: RibTicklerPage,
});

const aboutRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/about",
  component: AboutPage,
});

const messagesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/messages",
  validateSearch: (search: Record<string, unknown>) => ({
    to: typeof search.to === "string" ? search.to : "",
  }),
  component: MessagesPage,
});

const routeTree = rootRoute.addChildren([
  homeRoute,
  postRoute,
  userRoute,
  categoryRoute,
  tagRoute,
  createPostRoute,
  adminRoute,
  ribTicklerRoute,
  aboutRoute,
  messagesRoute,
]);

export const router = createRouter({ routeTree });

export type Router = typeof router;
