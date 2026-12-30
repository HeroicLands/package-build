/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Installed by the Gitea administrator, outside user-authored rendered markup.
(() => {
    const root = document.documentElement;
    function update() {
        const scheme = getComputedStyle(root).getPropertyValue("--is-dark-theme").trim();
        // An unknown custom theme keeps the renderer's explicit initial mode.
        if (scheme !== "true" && scheme !== "false") return;
        for (const preview of document.querySelectorAll(".markup.markdown .hl-preview")) {
            preview.classList.toggle("hl-preview-dark", scheme === "true");
            preview.classList.toggle("hl-preview-light", scheme === "false");
        }
    }
    new MutationObserver(update).observe(root, {
        attributes: true,
        attributeFilter: ["data-theme"],
        childList: true,
        subtree: true,
    });
    // Theme stylesheets can finish loading after data-theme changes.
    document.addEventListener("load", update, true);
    document.addEventListener("DOMContentLoaded", update, { once: true });
    update();
})();
