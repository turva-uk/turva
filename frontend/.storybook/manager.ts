/**
 * Storybook's own frame: Turva's name, with no logo, at the top of the side
 * bar in place of Storybook's. The browser tab's icon is set in
 * `manager-head.html`.
 */

import { addons } from "storybook/manager-api";
import { create } from "storybook/theming/create";

addons.setConfig({
  theme: create({
    base: "light",
    brandTitle: "Turva",
    brandTarget: "_self",
  }),
});
