/**
 * Storybook's own frame: Turva's logo and name at the top of the side bar,
 * in place of Storybook's. The logo is the app's favicon, served from
 * `public/` through `staticDirs`, so the two cannot drift apart.
 */

import { addons } from "storybook/manager-api";
import { create } from "storybook/theming/create";

addons.setConfig({
  theme: create({
    base: "light",
    brandTitle: "Turva",
    brandImage: "./favicon.svg",
    brandTarget: "_self",
  }),
});
