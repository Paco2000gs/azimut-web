import lazyWithPreload from './utils/lazyWithPreload';

// Public routes split out of the main bundle. Each pattern must match the
// paths App.jsx routes to that page, so main.jsx can load the right chunk
// before the first render (see utils/lazyWithPreload.js).
export const Blog = lazyWithPreload(() => import('./pages/Blog'));
export const BlogPost = lazyWithPreload(() => import('./pages/BlogPost'));
export const PropertyDetail = lazyWithPreload(() => import('./pages/PropertyDetail'));

const ROUTE_CHUNKS = [
    [/^\/blog\/?$/, Blog],
    [/^\/blog\/[^/]+\/?$/, BlogPost],
    [/^\/propert(y|ies)\/[^/]+\/?$/, PropertyDetail],
];

/** Loads the chunk for `pathname`, if it has one. Never rejects. */
export function preloadRoute(pathname) {
    const match = ROUTE_CHUNKS.find(([pattern]) => pattern.test(pathname));
    return match ? match[1].preload().catch(() => {}) : Promise.resolve();
}
