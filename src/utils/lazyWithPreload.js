import { createElement, lazy } from 'react';

/**
 * React.lazy with a preload() that lets the first render skip Suspense.
 *
 * main.jsx uses createRoot, not hydrateRoot, so the first commit replaces the
 * prerendered HTML. If that commit hit a pending lazy route, the visitor would
 * see the page vanish into the Suspense fallback until the chunk arrived.
 * Calling preload() for the current route before rendering avoids that: once
 * the module has loaded, the component renders it directly and never suspends.
 * React.lazy alone cannot do this, since it suspends on first render even when
 * the import has already resolved.
 */
export default function lazyWithPreload(factory) {
    let Loaded = null;
    let promise = null;

    const load = () => {
        if (!promise) {
            promise = factory().then(module => {
                Loaded = module.default;
                return module;
            });
            // A failed download must not poison later attempts.
            promise.catch(() => { promise = null; });
        }
        return promise;
    };

    const LazyComponent = lazy(load);

    function PreloadableComponent(props) {
        return createElement(Loaded || LazyComponent, props);
    }
    PreloadableComponent.preload = load;

    return PreloadableComponent;
}
