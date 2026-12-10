import { router } from '@inertiajs/vue3';

// Opens a page that needs a signed-in learner. A guest gets a full page load, because the sign-in
// redirect goes to Google, which an Inertia visit can't follow; they come back to this page afterwards.
export function openSignedIn(path: string, signedIn: boolean) {
    if (signedIn) router.visit(path);
    else window.location.assign(path);
}

export const missionPath = (id: string) => '/missions/' + encodeURIComponent(id);
